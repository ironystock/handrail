import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { open, sent } from './helpers.mjs';
import { ASK, act, answer, assertOk, begin, codeOf, press, question, result, settled } from './acting.mjs';

/**
 * Runs a script that can start calls with run(name, ...steps), and gives their results. They are kept in sessionStorage,
 * because the document they resolve in is about to go, and what it tells this process on the way out can be lost.
 */
async function leaving(page, script, names = ['it']) {
  await page.evaluate(`(() => { const run = (name, ...steps) => { htmx.handrail.act({ steps }).then(r => sessionStorage.setItem(name, JSON.stringify(r))); };
    setTimeout(() => { ${script} }); })()`);
  await page.waitForFunction(all => all.every(name => sessionStorage.getItem(name) !== null), names);
  const read = () => page.evaluate(all => all.map(name => [name, JSON.parse(sessionStorage.getItem(name))]), names);
  // The document can change under the first look. The second one is at the next page, which has the same storage.
  return new Map(await read().catch(read));
}
const pathOf = url => new URL(url).pathname;
const NEXT = { '/next': 'Next page' };

test('§9.6 later steps don\'t run: stopped, no error; and queued calls are aborted', async t => {
  const page = await open(t, '<a href="/next">Leave</a><button hx-post="/x">Go</button>', { routes: { '/next': async () => { await new Promise(done => setTimeout(done, 80)); return 'Next'; } } });
  const all = await leaving(page, `run('first', { do: 'follow', label: 'Leave' }, { do: 'press', label: 'Go' }, { do: 'press', label: 'Go' });
    run('second', { do: 'press', label: 'Go' });`, ['first', 'second']);
  const first = all.get('first');
  assert.deepEqual([first.ok, first.error, first.stopped, first.steps.length], [false, undefined, { step: 2, reason: 'navigating' }, 1]);
  assert.equal(codeOf(all.get('second')), 'aborted/not-done');
  await page.waitForURL('**/next');
  assert.deepEqual(sent(), ['GET /next']);
});

/** What the browser does when the document comes back from its back/forward cache. */
test('§9.6 the browser\'s own back/forward cache, where it can be turned on', async t => {
  // Playwright turns the cache off, so this needs a browser of its own.
  const wanted = process.env.HANDRAIL_BROWSER || 'msedge';
  const own = await chromium.launch({ ...(wanted === 'chromium' ? {} : { channel: wanted }), ignoreDefaultArgs: ['--disable-back-forward-cache'] });
  t.after(() => own.close());
  const cached = { headers: { 'Cache-Control': 'no-cache' } };
  // `open` serves the page. This browser then loads the same address.
  const served = await open(t, '<button hx-post="/x" hx-confirm="Sure?">Go</button><button hx-post="/y">Next</button>',
    { ...cached, scripts: { '/ask.js': `${ASK} addEventListener('pageshow', e => { window.cameBack = e.persisted; });` }, routes: { '/next': { body: 'Next page', ...cached } } });
  const page = await own.newPage();
  await page.goto(served.url());
  await page.evaluate(() => { window.marker = 1; });
  await begin(page, press('Go'), press('Next'));
  await question(page);
  await page.goto(new URL('/next', served.url()).href);
  await page.evaluate(() => { history.back(); }).catch(() => {});
  await page.waitForURL('**/page', { waitUntil: 'commit' });
  const isRestored = await page.waitForFunction(() => window.cameBack !== undefined).then(() => page.evaluate(() => window.cameBack && window.marker === 1));
  if (!isRestored) {
    t.skip('this browser didn\'t keep the page in its cache');
    return;
  }
  assert.equal(codeOf(await result(page)), 'aborted/not-done');
  await answer(page, true);
  assert.deepEqual(await settled(page), ['GET /next'].filter(line => sent().includes(line)));
  assertOk(await act(page, press('Next')));
});
