// Helpers for the tests of the act side. The browser's own events and the server's log are what count.
import assert from 'node:assert/strict';
import { open, sent } from './helpers.mjs';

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

/** Sends a request that isn't handrail's, so that everything sent before it has reached the server. */
export async function settled(page) {
  await page.evaluate(() => fetch('/sentinel', { method: 'POST' }));
  return sent().filter(line => !line.includes('/sentinel'));
}

export const pause = (page, ms) => page.evaluate(wait => new Promise(done => setTimeout(done, wait)), ms);

/** The result's error code, or 'ok', with the outcome if there is one. */
export const codeOf = ({ ok, error }) => ok ? 'ok' : `${error?.code}/${error?.outcome}`;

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
