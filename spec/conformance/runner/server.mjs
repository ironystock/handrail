// The runner's server: the case page, htmx, the client under test, the shared scripts, and the case's routes. It logs
// what the page sent, except the page itself, those scripts and the runner's own requests.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { expand } from './text.mjs';

export const CSP = "script-src 'self'";
export const PAGE = '/page';
const SCRIPTS = new URL('../scripts/', import.meta.url);
/** A request the runner makes to know that everything the page sent before it has arrived. */
export const SETTLE = '/conformance/settle';

/** A header value as bytes on the wire. A string is printable ASCII; { "$latin1": text } is one byte per character. */
function headerValue(value, templates) {
  if (value !== null && typeof value === 'object' && !Array.isArray(value) && '$latin1' in value) {
    const text = expand(value.$latin1, templates);
    if (/[^\x00-\xff]/u.test(text)) throw new Error('a $latin1 header value has a character above U+00FF');
    // Node's writeHead sends each character of a string as one byte (checked on Node 24.14.0: "é" goes out as E9).
    return text;
  }
  const text = expand(value, templates);
  if (/[^\x20-\x7e]/u.test(text)) throw new Error(`header value ${JSON.stringify(text.slice(0, 40))} isn't printable ASCII; use $latin1`);
  return text;
}

export async function startServer({ client, htmx }) {
  const fixed = new Map([
    ['/htmx.js', readFileSync(htmx, 'utf8')],
    ['/hx-handrail.js', readFileSync(client, 'utf8')],
    ...['functions', 'actions', 'harness', 'wiring', 'model-context'].map(name =>
      [`/conformance/${name}.js`, readFileSync(new URL(`${name}.js`, SCRIPTS), 'utf8')])
  ]);
  let current = null; // { html, routes, templates, gates, log, over }

  const gate = name => {
    const { gates } = current;
    if (!gates.has(name)) {
      let release;
      const opened = new Promise(resolve => { release = resolve; });
      gates.set(name, { opened, release });
    }
    return gates.get(name);
  };

  const server = createServer(async (request, response) => {
    const now = current;
    const [path, query = ''] = request.url.split('?');
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const headers = { 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store' };
    if (fixed.has(path)) {
      response.writeHead(200, { ...headers, 'Content-Type': 'text/javascript; charset=utf-8' });
      response.end(fixed.get(path));
      return;
    }
    if (!now || path === PAGE || path === SETTLE || path === '/favicon.ico') {
      response.writeHead(path === PAGE && now ? 200 : 204, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
      response.end(path === PAGE && now ? now.html : '');
      return;
    }
    now.log.push({ method: request.method, path, query, body: Buffer.concat(chunks).toString(),
      handrail: request.headers['hx-handrail'] ?? null });
    const route = now.routes[path];
    try {
      await respond(route, now, request, response, headers);
    } catch (error) {
      if (!now.over) now.problems.push(`server: ${error.message}`);
      request.socket.destroy();
    }
  });

  async function respond(route, now, request, response, headers) {
    if (!route) {
      response.writeHead(204, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
      response.end();
      return;
    }
    const held = route.gate ? gate(route.gate).opened : null;
    if (held && route.hold !== 'body') await held;
    if (route.delay) await new Promise(done => setTimeout(done, route.delay));
    if (now.over) return;
    if (route.hangUp) {
      request.socket.destroy();
      return;
    }
    const own = Object.fromEntries(Object.entries(route.headers ?? {}).map(([name, value]) => [name, headerValue(value, now.templates)]));
    response.writeHead(route.status ?? 200, { ...headers, 'Content-Type': `${route.type ?? 'text/html'}; charset=utf-8`, ...own });
    if (held && route.hold === 'body') {
      response.flushHeaders();
      await held;
      if (now.over) return;
    }
    response.end(expand(route.body ?? '', now.templates));
  }

  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    /** Serve this case from now on. */
    begin(html, one) {
      current = { html, routes: one.routes ?? {}, templates: one.templates ?? {}, gates: new Map(), log: [], problems: [], over: false };
      return current;
    },
    release: name => gate(name).release(),
    /** End the case: held answers are let go of, and nothing more is written for them. */
    end() {
      if (!current) return;
      current.over = true;
      for (const { release } of current.gates.values()) release();
      current = null;
    },
    async close() {
      server.closeAllConnections();
      await new Promise(done => server.close(done));
    }
  };
}
