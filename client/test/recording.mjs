// What the recorder (recorder.mjs) and the replay test share: the demo's base path, its static files, the run itself,
// and how an exchange is written down. The format is described in ../../examples/issues/recording/README.md.
import { readFileSync } from 'node:fs';
import { click } from './example-server.mjs';

export { FORMAT } from '../../examples/issues/recording/player.mjs';
export const BASE = '/demo/handrail';
export const PAGE = `${BASE}/demo`;
export const FILE = new URL('../../examples/issues/recording/demo.json', import.meta.url);
/** The reads the recorder also asks for itself in every state: the page, and the activity list, which polls. */
export const PROBES = [PAGE, `${BASE}/activity`];
/** The files the page loads that are files, not answers: where each is served, and where it is in the repo. */
export const STATIC = {
  [`${BASE}/app.css`]: 'examples/issues/static/app.css',
  [`${BASE}/js/app.js`]: 'examples/issues/static/app.js',
  [`${BASE}/js/demo-agent.js`]: 'examples/issues/static/demo-agent.js',
  [`${BASE}/js/htmx.min.js`]: 'examples/issues/static/vendor/htmx.min.js',
  [`${BASE}/js/hx-handrail.js`]: 'client/hx-handrail.js',
  [`${BASE}/js/webmcp-polyfill.js`]: 'examples/issues/static/vendor/webmcp-polyfill.js'
};
export const clientVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

/** Response headers that are recorded. Request headers: every HX-* header. */
const ANSWERED = /^(content-type|location|hx-.*)$/;
/** hx-current-url as HX-Current-URL. */
const nameOf = name => name.split('-').map(part => part === 'hx' ? 'HX' : part === 'url' ? 'URL' : part[0].toUpperCase() + part.slice(1)).join('-');

/** [name, value] pairs as an object with fixed names. A repeated name gets its values joined, as HTTP allows. */
function headersOf(pairs, keep, origin) {
  const out = {};
  for (const { name, value } of pairs) {
    if (!keep.test(name.toLowerCase())) continue;
    const key = nameOf(name.toLowerCase());
    // HX-Current-URL names the page, and the recorder's origin has a port that changes from run to run.
    const text = key === 'HX-Current-URL' && value.startsWith(`${origin}/`) ? value.slice(origin.length) : value;
    out[key] = key in out ? `${out[key]}, ${text}` : text;
  }
  return out;
}

/** A Playwright request as { method, target, body, headers }, with the path and query in target. */
export async function requestOf(request, origin) {
  const url = new URL(request.url());
  const headers = headersOf(await request.headersArray(), /^hx-/, origin);
  return { method: request.method(), target: url.pathname + url.search, body: request.postDataBuffer()?.toString('utf8') ?? '', headers };
}

/** An answer as { status, headers, body }, from [{ name, value }] headers and a body. */
export const answerOf = (status, pairs, body) => ({ status, headers: headersOf(pairs, ANSWERED, ''), body });

/**
 * Whether the page sent this read on a timer: the activity list's poll every 5 s, an htmx request that no agent step
 * caused. Whether one happens during a run depends on how long the run takes, so runs leave them out.
 */
export const isPoll = ({ method, target, headers }) => method === 'GET' && target === `${BASE}/activity`
  && headers['HX-Request'] === 'true' && headers['HX-Source'] === 'ul#activity' && !('HX-Handrail' in headers);

/** JSON with every object's keys sorted, two spaces and a final newline, so that the same recording is the same bytes. */
export function stable(value) {
  const sorted = item => Array.isArray(item) ? item.map(sorted)
    : item && typeof item === 'object' ? Object.fromEntries(Object.keys(item).sort().map(key => [key, sorted(item[key])]))
      : item;
  return `${JSON.stringify(sorted(value), null, 2)}\n`;
}

/** Opens the demo and waits until Run can be pressed. */
export async function openDemo(page, origin) {
  await page.goto(`${origin}${PAGE}`);
  await page.locator('#demo-run:not([disabled])').waitFor();
}

/**
 * Runs the demo as example-demo.test.mjs does: open it, press Run with the mouse, and answer the delete with
 * `outcome`, 'approve' or 'decline', after the dialog's first half second. `atConfirm` may look at the page while the
 * dialog is open. Gives the transcript.
 */
export async function runDemo(page, origin, outcome, atConfirm = async () => {}) {
  await openDemo(page, origin);
  await click(page, '#demo-run');
  await page.locator('#confirm[open]').waitFor();
  await atConfirm();
  await page.waitForTimeout(800); // the dialog ignores a click in its first half second
  await click(page, outcome === 'approve' ? '#confirm-yes' : '#confirm-no');
  await page.locator('#demo-run', { hasText: 'Reset the example' }).waitFor();
  return page.locator('#demo-transcript > li > p').allInnerTexts();
}

/** Presses Reset, a form that posts and is redirected back to the demo, and waits for the new page. */
export async function resetDemo(page) {
  await Promise.all([page.waitForEvent('load'), click(page, '#demo form button')]);
  await page.locator('#demo-run:not([disabled])').waitFor();
}
