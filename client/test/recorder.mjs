// Records the demo: runs it on the real example server, under the base path, in a real browser, once for each answer
// to the delete, and writes down every exchange. The format is in ../../examples/issues/recording/README.md.
//
// Every request the page sends, except the static files, goes through one queue, so the server answers one at a time
// and the recorder always knows which state answered. A write (any method but GET) moves to the next state. Right
// after each write, and at the start, the recorder asks for PROBES itself, so that a read a replay makes at another
// time, such as a poll, still has its answer. A state is known by those answers: two states with the same ones are one.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { startExample } from './example-server.mjs';
import { BASE, FORMAT, PAGE, PROBES, STATIC, answerOf, clientVersion, isPoll, openDemo, requestOf, resetDemo, runDemo } from './recording.mjs';

/** The states, each { reads: { target: answer }, writes: [{ request, response, next }] }, and the probes of each. */
class Graph {
  states = [];
  probed = [];

  /** The state these probes belong to: one that gave the same answers, or a new one. */
  enter(probes) {
    const found = this.probed.findIndex(one => isDeepStrictEqual(one, probes));
    if (found >= 0) return found;
    this.states.push({ reads: { ...probes }, writes: [] });
    this.probed.push(probes);
    return this.states.length - 1;
  }

  read(state, target, answer) {
    const { reads } = this.states[state];
    if (target in reads) assert.deepEqual(answer, reads[target], `GET ${target} had two answers in state ${state}`);
    else reads[target] = answer;
  }

  write(from, request, response, probes) {
    const next = this.enter(probes);
    const { method, target, body } = request;
    const known = this.states[from].writes.find(({ request: one }) => one.method === method && one.target === target && one.body === body);
    if (known) assert.deepEqual(known, { request, response, next }, `${method} ${target} had two outcomes in state ${from}`);
    else this.states[from].writes.push({ request, response, next });
    return next;
  }
}

/** The server's answers to PROBES now, asked by Node with no headers. */
async function probe(origin) {
  const out = {};
  for (const target of PROBES) {
    const response = await fetch(origin + target, { redirect: 'manual' });
    out[target] = answerOf(response.status, [...response.headers].map(([name, value]) => ({ name, value })), await response.text());
  }
  return out;
}

/** Runs the demo once from the seed. Gives the log of the run, and what the page said. */
async function runOnce(browser, origin, graph, outcome) {
  const page = await browser.newPage();
  const problems = [];
  const log = [];
  page.on('pageerror', error => problems.push(`threw: ${error.message}`));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(`${message.type()}: ${message.text()}`); });
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', event => {
    console.error(`CSP: ${event.violatedDirective} ${event.blockedURI}`);
  }));
  let state = graph.enter(await probe(origin));
  assert.equal(state, 0, 'the run doesn\'t start from the seed');

  const exchange = async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || !url.pathname.startsWith(`${BASE}/`)) throw new Error(`left the base: ${request.url()}`);
    if (url.pathname in STATIC && request.method() === 'GET' && !url.search) return route.continue();
    const sent = await requestOf(request, origin);
    const response = await route.fetch({ maxRedirects: 0 });
    const answer = answerOf(response.status(), response.headersArray(), (await response.body()).toString('utf8'));
    const from = state;
    if (sent.method === 'GET') graph.read(state, sent.target, answer);
    else state = graph.write(from, sent, answer, await probe(origin));
    if (!isPoll(sent)) log.push({ state: from, request: sent });
    return route.fulfill({ response });
  };
  // Playwright didn't route the request that follows a redirect, such as Reset's (Edge 158 and Chromium 160), so the
  // server answers it directly. It is logged here, and its answer must be the one the state has.
  const followed = [];
  page.on('request', request => {
    if (!request.redirectedFrom()) return;
    followed.push((async () => {
      const sent = await requestOf(request, origin);
      if (new URL(request.url()).origin !== origin || !sent.target.startsWith(`${BASE}/`)) throw new Error('left the base');
      log.push({ state, request: sent });
      const response = await request.response();
      graph.read(state, sent.target, answerOf(response.status(), await response.headersArray(), (await response.body()).toString('utf8')));
    })().catch(error => problems.push(`${request.url()}: ${error.message}`)));
  });
  let queue = Promise.resolve();
  await page.route('**/*', route => {
    queue = queue.then(() => exchange(route)).catch(error => {
      problems.push(`${route.request().method()} ${route.request().url()}: ${error.message}`);
      return route.abort().catch(() => {});
    });
    return queue;
  });

  // Reset can be pressed whenever the demo isn't running: before Run, and after either outcome.
  if (outcome === 'approve') {
    await openDemo(page, origin);
    await resetDemo(page);
  }
  const lines = await runDemo(page, origin, outcome);
  const htmx = await page.evaluate(() => htmx.version);
  await resetDemo(page);
  await queue;
  await Promise.all(followed);
  await page.close();
  assert.deepEqual(problems, [], `the ${outcome} run had problems`);
  assert.match(lines[5], outcome === 'approve' ? /approved by the person/ : /^Not done \(declined\)/, lines.join('\n'));
  assert.match(lines[6], /^Not done \(refused\)/, lines.join('\n'));
  assert.equal(state, 0, 'Reset didn\'t bring back the seed');
  return { log, htmx };
}

/** Records both runs on a new server, and gives the recording. */
export async function record() {
  const { origin, browser, stop } = await startExample({ base: BASE });
  try {
    const graph = new Graph();
    const runs = {};
    let htmx;
    for (const outcome of ['approve', 'decline']) {
      assert.equal((await fetch(`${origin}/test/reset`, { method: 'POST' })).status, 204);
      ({ log: runs[outcome], htmx } = await runOnce(browser, origin, graph, outcome));
    }
    return { format: FORMAT, client: clientVersion, htmx, base: BASE, page: PAGE, probes: PROBES, static: STATIC, states: graph.states, runs };
  } finally {
    await stop();
  }
}
