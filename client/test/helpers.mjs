// Shared by every test file: one browser and one local server for each, and pages under `script-src 'self'`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before } from 'node:test';
import { chromium } from 'playwright-core';
import { join } from '../build.mjs';

export const CSP = "script-src 'self'";
const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');

let browser;
let server;
let origin;
/** path -> { type, body, status, headers }, for the page under test */
let routes = new Map();

const fixed = new Map([
  ['/htmx.js', file('../node_modules/htmx.org/dist/htmx.js')],
  ['/htmx.min.js', file('../node_modules/htmx.org/dist/htmx.min.js')],
  ['/hx-handrail.js', file('../hx-handrail.js')],
  ['/hx-handrail-exposed.js', join([{ name: '98-expose.js', text: file('98-expose.js') }])]
]);

before(async () => {
  server = createServer((request, response) => {
    const path = request.url.split('?')[0];
    const route = routes.get(path) ?? (fixed.has(path) ? { type: 'text/javascript', body: fixed.get(path) } : null);
    response.writeHead(route ? route.status ?? 200 : 204, {
      'Content-Type': `${route?.type ?? 'text/html'}; charset=utf-8`,
      'Content-Security-Policy': CSP,
      'Cache-Control': 'no-store',
      ...route?.headers
    });
    response.end(route?.body ?? '');
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${server.address().port}`;
  // An installed Edge by default. CI sets HANDRAIL_BROWSER=chromium for the one playwright-core installs.
  const wanted = process.env.HANDRAIL_BROWSER || 'msedge';
  browser = await chromium.launch(wanted === 'chromium' ? {} : { channel: wanted });
});

after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  await new Promise(done => server ? server.close(done) : done());
});

/**
 * Open a page with this body. Options:
 * - config: the content of the htmx-config meta tag
 * - head: more markup for the head
 * - scripts: { '/name.js': source }, loaded after handrail
 * - routes: { '/path': html or { body, status, headers } }, for requests the page makes
 * - exposed: load the build that has htmx.handrail.internals
 * - handrail, htmx: false to leave that script out; htmx: 'min' for the minified one
 * - path: where the page is served
 *
 * When the test ends, it fails if anything broke the CSP, threw, or logged an error, unless `allow` matches it.
 */
export async function open(t, body, options = {}) {
  const { config, head = '', scripts = {}, exposed = false, handrail = true, htmx = true, path = '/page', allow = null } = options;
  const script = src => `<script src="${src}"></script>`;
  const client = handrail ? script(exposed ? '/hx-handrail-exposed.js' : '/hx-handrail.js') : '';
  const meta = config ? `<meta name="htmx-config" content='${config}'>` : '';
  routes = new Map(Object.entries(options.routes ?? {}).map(([at, route]) =>
    [at, typeof route === 'string' ? { body: route } : route]));
  for (const [at, source] of Object.entries(scripts)) routes.set(at, { type: 'text/javascript', body: source });
  routes.set(path.split('?')[0], {
    body: `<!DOCTYPE html><html lang="en"><head><title>Test page</title>${meta}${head}${htmx ? script(htmx === 'min' ? '/htmx.min.js' : '/htmx.js') : ''}${client}`
      + `${Object.keys(scripts).map(script).join('')}</head><body>${body}</body></html>`
  });

  const page = await browser.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(`threw: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') problems.push(`logged: ${message.text()}`); });
  t.after(async () => {
    const violations = await page.evaluate(() => window.cspViolations ?? []).catch(() => []);
    await page.close();
    assert.deepEqual([...problems, ...violations].filter(text => !allow?.test(text)), []);
  });
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => {
      window.cspViolations.push(`CSP: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  await page.goto(origin + path);
  return page;
}

export const snapshot = page => page.evaluate(() => htmx.handrail.snapshot());
export const query = (page, input) => page.evaluate(given => htmx.handrail.query(given), input);
export const controls = async page => (await snapshot(page)).controls;
export const labels = async page => (await controls(page)).map(control => control.label);

/** The only control in a snapshot that has this label. */
export async function control(page, label) {
  const found = (await controls(page)).filter(one => one.label === label);
  assert.equal(found.length, 1, `${found.length} controls are labelled ${JSON.stringify(label)}`);
  return found[0];
}

/** Resolve a step with the exposed build. */
export const resolve = (page, step) => page.evaluate(given => htmx.handrail.internals.resolve(given), step);

/** Fetch a route with real htmx and swap it in. Resolves once htmx has swapped and processed it. */
export const swap = (page, url, target, style) => page.evaluate(
  ([from, to, how]) => htmx.ajax('GET', from, { target: to, swap: how }), [url, target, style]);

export const without = (object, ...keys) =>
  Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));
