// The demo replayed from examples/issues/recording/demo.json, with no Go server: Playwright answers a made-up https
// origin (so the page is a secure context, which WebMCP needs). The static files come from the repo, and everything
// else only from the recording, through the reference player. A request it can't answer, a write out of order, and
// any request outside the base path fail the test. The outcomes are those of the live test, example-demo.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { createPlayer } from '../../examples/issues/recording/player.mjs';
import { BASE, FILE, PAGE, isPoll, openDemo, requestOf, resetDemo, runDemo } from './recording.mjs';

const ORIGIN = 'https://handrail.example';
const NEW = 'Example: filed by the scripted agent';
// The example server's policy (server.go), which the recording leaves out.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; "
  + "form-action 'self'; frame-ancestors 'none'";
const recording = JSON.parse(readFileSync(FILE, 'utf8'));
const repo = new URL('../../', import.meta.url);
const fromDisk = file => readFileSync(new URL(process.env.HANDRAIL_FILE === 'min' ? file.replace(/^client\/hx-handrail\.js$/, 'client/hx-handrail.min.js') : file, repo));

let browser;
before(async () => {
  const wanted = process.env.HANDRAIL_BROWSER || 'msedge';
  browser = await chromium.launch(wanted === 'chromium' ? {} : { channel: wanted });
});
after(() => browser?.close());

/**
 * A page whose every request is answered from disk or by a new player, and what happened to its requests. `failed`
 * rejects at the first request that leaves the base or that the recording can't answer.
 */
async function replay(t) {
  const player = createPlayer(recording);
  const seen = { log: [], unanswered: [], outside: [], problems: [], followed: [] };
  let fail;
  const failed = new Promise((_, reject) => { fail = reject; });
  failed.catch(() => {});
  const page = await browser.newPage();
  t.after(() => page.close());
  page.on('pageerror', error => seen.problems.push(`threw: ${error.message}`));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) seen.problems.push(`${message.type()}: ${message.text()}`); });
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', event => {
    console.error(`CSP: ${event.violatedDirective} ${event.blockedURI}`);
  }));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== ORIGIN || !url.pathname.startsWith(`${BASE}/`)) {
      seen.outside.push(`${request.method()} ${request.url()}`);
      fail(new Error(`a request left the base path: ${seen.outside.at(-1)}`));
      return route.abort();
    }
    if (player.isStatic(url.pathname) && request.method() === 'GET' && !url.search) {
      const type = url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript';
      return route.fulfill({ body: fromDisk(recording.static[url.pathname]), headers: { 'Content-Type': `${type}; charset=utf-8` } });
    }
    const sent = await requestOf(request, ORIGIN);
    if (!isPoll(sent)) seen.log.push({ state: player.state, request: sent });
    const answer = player.answer(sent);
    if (!answer) {
      seen.unanswered.push(`${sent.method} ${sent.target} ${sent.body} in state ${player.state}`);
      fail(new Error(`the recording has no answer for ${seen.unanswered.at(-1)}`));
      return route.abort();
    }
    // Playwright didn't route the request that follows a fulfilled redirect (Chromium 160, 2026-12-16), so it is
    // followed here.
    if (request.isNavigationRequest() && answer.status >= 300 && answer.status < 400) {
      await route.fulfill({ status: 204 });
      seen.followed.push(page.goto(ORIGIN + answer.headers.Location));
      return;
    }
    const isPage = answer.headers['Content-Type']?.startsWith('text/html');
    return route.fulfill({ status: answer.status, headers: { ...answer.headers, ...isPage && { 'Content-Security-Policy': CSP } }, body: answer.body });
  });
  return { page, player, seen, failed };
}

/** Runs the demo, checks what the dialog said, and gives the transcript. */
async function run({ page, failed }, outcome) {
  return Promise.race([failed, runDemo(page, ORIGIN, outcome, async () => {
    assert.notEqual(await page.locator('#demo').getAttribute('data-api'), 'none');
    const words = (await page.locator('#confirm').innerText()).replace(/\s+/g, ' ');
    for (const part of [`Deletes #6, “${NEW}”`, `DELETE ${BASE}/issues/6`, 'an agent in the browser']) assert.ok(words.includes(part), `${part} in ${words}`);
  })]);
}

const titles = page => page.locator('#issue-rows th').allInnerTexts();
const toolNames = page => page.evaluate(async () => (await document.modelContext.getTools()).map(tool => tool.name).sort());

/** What the page says once the person approved, as in the live test, with the base in each path. */
async function checkApproved(page, lines) {
  assert.equal(lines.length, 8, lines.join('\n'));
  assert.equal(lines[0], '4 tools: close_issue, handrail_act, handrail_query, handrail_snapshot.');
  assert.match(lines[1], /^Sees \d+ controls/);
  assert.equal(lines[2], 'Done. Sent nothing.');
  assert.equal(lines[3], `Done. Sent POST ${BASE}/issues 200.`);
  assert.equal(lines[4], `Done. Sent POST ${BASE}/issues/3/close 200.`);
  assert.equal(lines[5], `Done. Sent DELETE ${BASE}/issues/6 200, approved by the person.`);
  assert.match(lines[6], /^Not done \(refused\): The page's rule doesn't permit it/);
  assert.equal(lines[7], 'Deleted #6 request says: agent | Closed #3 request says: agent | Created #6 request says: agent');
  assert.ok(!(await titles(page)).includes(NEW));
  assert.match(await page.locator('#issue-3').innerText(), /Closed/);
  assert.match(await page.locator('#transfer').innerText(), /Owner: Alex Example/);
  assert.deepEqual(await toolNames(page), ['close_issue', 'handrail_act', 'handrail_query', 'handrail_snapshot']);
}

/** Presses Reset, and checks that the page and the player are back at the seed. */
async function reset({ page, player, seen, failed }) {
  await Promise.race([failed, resetDemo(page)]);
  await Promise.all(seen.followed);
  assert.equal(page.url(), ORIGIN + PAGE);
  assert.equal(player.state, 0);
  assert.equal(await page.locator('#demo-transcript > li').count(), 0);
  assert.equal((await titles(page)).length, 5);
  assert.equal(await page.locator('#activity').innerText(), 'Nothing yet.');
}

/** Nothing went wrong, and the page sent what it sent when it was recorded, in the same order and states. */
function checkRun({ seen }, outcome) {
  assert.deepEqual(seen.outside, [], 'requests left the base path');
  assert.deepEqual(seen.unanswered, [], 'the recording has no answer for these');
  assert.deepEqual(seen.problems, []);
  if (outcome) assert.deepEqual(seen.log, recording.runs[outcome]);
}

test('replayed with no server: Reset, the person approves, Reset, and the demo runs again', async t => {
  const replayed = await replay(t);
  const { page } = replayed;
  await Promise.race([replayed.failed, openDemo(page, ORIGIN)]);
  await reset(replayed);
  await checkApproved(page, await run(replayed, 'approve'));
  assert.equal(await page.evaluate(() => htmx.version), recording.htmx);

  // The activity list polls every 5 s. The run was over sooner, but a poll now, in a state the page never polled in
  // when it was recorded, still has an answer.
  const poll = await page.waitForResponse(async response => isPoll(await requestOf(response.request(), ORIGIN)), { timeout: 7000 });
  assert.equal(poll.status(), 200);
  await reset(replayed);
  checkRun(replayed, 'approve');

  // Reset led back to the seed, so the same recording answers a second run.
  await checkApproved(page, await run(replayed, 'approve'));
  checkRun(replayed);
});

test('replayed with no server, the person declines, and Reset goes back to the seed', async t => {
  const replayed = await replay(t);
  const { page } = replayed;
  const lines = await run(replayed, 'decline');
  assert.match(lines[5], /^Not done \(declined\)/);
  assert.match(lines[6], /^Not done \(refused\)/);
  assert.equal(lines[7], 'Closed #3 request says: agent | Created #6 request says: agent');
  assert.ok((await titles(page)).includes(NEW));
  await reset(replayed);
  checkRun(replayed, 'decline');
});
