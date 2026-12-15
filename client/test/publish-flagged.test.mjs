// Publishing in a build that has WebMCP behind a flag. A flagged build is not browser support (RESEARCH.md §2.5).
// Skipped, with a message, where the flag gives no document.modelContext.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { CSP } from './helpers.mjs';

const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const scripts = { '/htmx.js': file('../node_modules/htmx.org/dist/htmx.js'), '/hx-handrail.js': file('../hx-handrail.js') };
const page = '<!DOCTYPE html><html lang="en"><head><title>Flagged</title><script src="/htmx.js"></script>'
  + '<script src="/hx-handrail.js"></script></head><body><button hx-post="/x">Go</button></body></html>';

test('§13.2, §13.3 a flagged build: the three tools are registered unchanged, run, and unpublish removes them', async t => {
  const wanted = process.env.HANDRAIL_BROWSER || 'msedge';
  const browser = await chromium.launch({ ...(wanted === 'chromium' ? {} : { channel: wanted }), args: ['--enable-blink-features=WebMCP'] });
  t.after(() => browser.close());
  const tab = await browser.newPage();
  const problems = []; // publish logs what waitForToolsUntil throws, so a logged error fails the test
  tab.on('pageerror', error => problems.push(error.message));
  tab.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  // localhost is a secure context, which document.modelContext needs. Nothing leaves the browser.
  await tab.route('http://localhost/**', route => {
    const { pathname } = new URL(route.request().url());
    const isScript = pathname in scripts;
    route.fulfill({ contentType: isScript ? 'text/javascript' : 'text/html', headers: { 'Content-Security-Policy': CSP },
      body: isScript ? scripts[pathname] : page });
  });
  await tab.goto('http://localhost/page');
  if (!await tab.evaluate(() => Boolean(document.modelContext))) {
    t.skip(`${wanted} with --enable-blink-features=WebMCP has no document.modelContext`);
    return;
  }
  const seen = await tab.evaluate(async () => {
    const published = await htmx.handrail.publish({ allow: () => true });
    const listed = await document.modelContext.getTools();
    const mine = listed.map(({ name, description, inputSchema }) => ({ name, description, inputSchema: JSON.parse(JSON.stringify(inputSchema)) }));
    const act = listed.find(({ name }) => name === 'handrail_act');
    const run = async steps => JSON.parse(await document.modelContext.executeTool(act, { steps }));
    const codes = [(await run([{ do: 'press', label: 'Go' }])).ok, (await run([])).error.code];
    published.unpublish();
    const left = (await document.modelContext.getTools()).length;
    return { tools: published.tools, mine, codes, left, again: (await htmx.handrail.publish({ allow: () => true })).tools.length };
  });
  const tools = await tab.evaluate(() => htmx.handrail.tools);
  const byName = list => list.toSorted((x, y) => (x.name < y.name ? -1 : 1)); // listed in another order
  assert.deepEqual({ ...seen, mine: byName(seen.mine) }, { tools: tools.map(({ name }) => name), mine: byName(tools), codes: [true, 'bad-call'], left: 0, again: 3 });
  assert.deepEqual(problems, []);
});
