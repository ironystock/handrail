// Shared by every test file: one browser and one local server for each, and pages under `script-src 'self'`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before } from 'node:test';
import { chromium } from 'playwright-core';
import { join, minify } from '../build.mjs';

export const CSP = "script-src 'self'";
const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');

/**
 * HANDRAIL_FILE=min runs the tests against hx-handrail.min.js: it is served as /hx-handrail.js, and every build that a
 * test makes is minified the same way. Unset, they run against hx-handrail.js.
 */
export const isMin = process.env.HANDRAIL_FILE === 'min';
if (![undefined, '', 'min'].includes(process.env.HANDRAIL_FILE)) throw new Error('HANDRAIL_FILE is min or unset');
/** The client with these fragments joined in, as the file under test is built. */
export const build = (extra = []) => (isMin ? minify(join(extra)) : join(extra));

let browser;
let server;
let origin;
/** path -> { type, body, status, headers } or a function that gives one, for the page under test */
let routes = new Map();
/** What reached the server from the page under test, except the page itself and its scripts. */
let received = [];
let pagePath = '/page';
/** Closes the open page, and fails if it had problems. */
let finish = async () => {};

const fixed = new Map([
  ['/htmx.js', file('../node_modules/htmx.org/dist/htmx.js')],
  ['/htmx.min.js', file('../node_modules/htmx.org/dist/htmx.min.js')],
  ['/hx-handrail.js', file(isMin ? '../hx-handrail.min.js' : '../hx-handrail.js')],
  ['/hx-handrail-exposed.js', build([{ name: '98-expose.js', text: file('98-expose.js') }])]
]);

before(async () => {
  server = createServer(async (request, response) => {
    const [path, query = ''] = request.url.split('?');
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const arrived = { method: request.method, path, query, body: Buffer.concat(chunks).toString(), headers: request.headers };
    let route = routes.get(path) ?? (fixed.has(path) ? { type: 'text/javascript', body: fixed.get(path) } : null);
    if (path !== '/favicon.ico' && path !== pagePath && route?.type !== 'text/javascript') received.push(arrived);
    if (typeof route === 'function') route = await route(arrived);
    if (route === 'hang up') {
      request.socket.destroy();
      return;
    }
    if (typeof route === 'string') route = { body: route };
    response.writeHead(route ? route.status ?? 200 : 204, {
      'Content-Type': `${route?.type ?? 'text/html'}; charset=utf-8`,
      'Content-Security-Policy': CSP,
      'Cache-Control': 'no-store',
      ...route?.headers
    });
    response.flushHeaders();
    response.end(await route?.body ?? '');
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
 * - routes: { '/path': html or { body, status, headers } }, for requests the page makes, or a function of the request
 *   that gives one of those, a promise of one, or 'hang up'. A promise as `body` sends the headers first. Anything else
 *   answers 204
 * - exposed: load the build that has htmx.handrail.internals
 * - handrail, htmx: false to leave that script out; htmx: 'min' for the minified one
 * - path: where the page is served
 *
 * A test has one page at a time: opening the next closes the last. The test fails if, by then, anything broke the CSP,
 * threw, or logged an error, unless `allow` matches it.
 */
export async function open(t, body, options = {}) {
  const { config, head = '', scripts = {}, exposed = false, handrail = true, htmx = true, path = '/page', allow = null } = options;
  await finish();
  const script = src => `<script src="${src}"></script>`;
  const client = handrail ? script(exposed ? '/hx-handrail-exposed.js' : '/hx-handrail.js') : '';
  const meta = config ? `<meta name="htmx-config" content='${config}'>` : '';
  routes = new Map(Object.entries(options.routes ?? {}).map(([at, route]) =>
    [at, typeof route === 'string' ? { body: route } : route]));
  for (const [at, source] of Object.entries(scripts)) routes.set(at, { type: 'text/javascript', body: source });
  routes.set(path.split('?')[0], {
    headers: options.headers,
    body: `<!DOCTYPE html><html lang="en"><head><title>Test page</title>${meta}${head}${htmx ? script(htmx === 'min' ? '/htmx.min.js' : '/htmx.js') : ''}${client}`
      + `${Object.keys(scripts).map(script).join('')}</head><body>${body}</body></html>`
  });

  received = [];
  pagePath = path.split('?')[0];
  const page = await browser.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(`threw: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') problems.push(`logged: ${message.text()}`); });
  finish = async () => {
    finish = async () => {};
    const violations = await page.evaluate(() => window.cspViolations ?? []).catch(() => []);
    await page.close();
    assert.deepEqual([...problems, ...violations].filter(text => !allow?.test(text)), []);
  };
  t.after(() => finish());
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => {
      window.cspViolations.push(`CSP: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  await page.goto(origin + path);
  return page;
}

/** What reached the server, as "POST /path?query body". */
export const sent = () => received.map(({ method, path, query, body }) =>
  `${method} ${path}${query ? `?${query}` : ''}${body ? ` ${body}` : ''}`);
/** The same requests whole, and the HX-Handrail header of each. */
export const requests = () => received;
export const marks = () => received.map(({ headers }) => headers['hx-handrail'] ?? null);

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
