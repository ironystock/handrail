// Helpers for the tests of the act side. The browser's own events and the server's log are what count.
import assert from 'node:assert/strict';
import { open, sent } from './helpers.mjs';

export const press = (label, more) => ({ do: 'press', label, ...more });

/** Runs act with these steps and gives its result. */
export const act = (page, ...steps) => page.evaluate(given => htmx.handrail.act({ steps: given }), steps);

/** Starts act and doesn't wait. `result(page)` gives what it resolves to. `cancel(page)` aborts it. */
export const begin = (page, ...steps) => page.evaluate(given => {
  window.stopper = new AbortController();
  window.pending = htmx.handrail.act({ steps: given }, { signal: window.stopper.signal });
  window.isDone = false;
  window.pending.then(() => { window.isDone = true; });
}, steps);
export const result = page => page.evaluate(() => window.pending);
export const cancel = page => page.evaluate(() => window.stopper.abort());

/**
 * A page script that asks by recording: `asked` holds what the handler got, and `answer(yes)` answers the last one.
 * `heard` holds every htmx:handrail:* event.
 */
export const ASK = `
  window.asked = [];
  window.withdrawn = 0;
  htmx.handrail.use({ confirm: (subject, { signal }) => new Promise(resolve => {
    asked.push(subject);
    window.answer = resolve;
    signal.addEventListener('abort', () => { withdrawn += 1; });
  }) });`;

export const EVENTS = `
  window.heard = [];
  for (const name of ['before:step', 'after:step', 'after:act', 'late']) {
    document.addEventListener('htmx:handrail:' + name, ({ detail }) => heard.push([name, detail]));
  }`;

/** Opens a page whose confirm handler is ASK. */
export const openAsking = (t, body, options = {}) =>
  open(t, body, { ...options, scripts: { '/ask.js': ASK, ...options.scripts } });

/** Waits for question number n and gives what the person was shown. */
export async function question(page, n = 1) {
  await page.waitForFunction(count => window.asked.length >= count, n);
  return page.evaluate(count => window.asked[count - 1], n);
}
export const answer = (page, yes) => page.evaluate(given => window.answer(given), yes);

/** Runs a marked press through to a yes. */
export async function approve(page, step = press('Go')) {
  await begin(page, step);
  await question(page);
  await answer(page, true);
  return result(page);
}

/** Sends a request that isn't handrail's, so that everything sent before it has reached the server. */
export async function settled(page) {
  await page.evaluate(() => fetch('/sentinel', { method: 'POST' }));
  return sent().filter(line => !line.includes('/sentinel'));
}

export const pause = (page, ms) => page.evaluate(wait => new Promise(done => setTimeout(done, wait)), ms);

/** The result's error code, or 'ok', with the outcome if there is one. */
export const codeOf = ({ ok, error }) => ok ? 'ok' : `${error?.code}/${error?.outcome}`;

/** The codes of every warning in a result. */
export const warned = ({ steps }) => steps.flatMap(step => (step.warnings ?? []).map(({ code }) => code));

export function assertOk(given, requests = null) {
  assert.equal(given.ok, true, JSON.stringify(given.error ?? given.stopped));
  if (requests) assert.deepEqual(given.steps.flatMap(step => step.requests.map(one => `${one.method} ${one.path} ${one.status}`)), requests);
}

/** A promise and the function that resolves it, to hold a server's answer back. */
export function gate() {
  let open;
  const opened = new Promise(resolve => { open = resolve; });
  return { open, opened };
}

/**
 * Runs act on a page that the step may leave, waits a little, and tells what came of it: `done`, the result or null;
 * `asked`, the questions so far, or null if the page was left; `sent`; and `path`, where the page is now.
 */
export async function attempt(page, steps, wait = 300) {
  await page.evaluate(given => {
    setTimeout(() => htmx.handrail.act({ steps: given }).then(done => sessionStorage.setItem('done', JSON.stringify(done))));
  }, [steps].flat());
  await new Promise(done => setTimeout(done, wait));
  const read = () => page.evaluate(() => ({ asked: window.asked ?? null, done: JSON.parse(sessionStorage.getItem('done')) }));
  return { ...await read().catch(read), sent: sent().filter(line => !line.includes('/sentinel')), path: new URL(page.url()).pathname };
}

/** A page script that runs once the body is there. Elements with an id are globals in it. */
export const ready = script => ({ '/ready.js': `addEventListener('DOMContentLoaded', () => { ${script} });` });
