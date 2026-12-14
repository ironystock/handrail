import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { open, sent, snapshot } from './helpers.mjs';
import { ASK, EVENTS, act, answer, assertOk, begin, codeOf, gate, openAsking, pause, question, result, settled } from './acting.mjs';

const press = label => ({ do: 'press', label });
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

test('§9.6 a native link and a native form: navigating, without the query, and the document goes', async t => {
  for (const [markup, step] of [
    ['<a href="/next?token=abc#part">Go</a>', { do: 'follow', label: 'Go' }],
    ['<form action="/next?x=1"><input name="q" type="hidden" value="secret"><button>Go</button></form>', press('Go')],
    ['<form aria-label="F" method="post" action="/next"><button>Go</button></form>', { do: 'submit', label: 'F' }]]) {
    const page = await open(t, markup, { routes: NEXT });
    const done = (await leaving(page, `run('it', ${JSON.stringify(step)});`)).get('it');
    assertOk(done);
    assert.deepEqual([pathOf(done.navigating), done.navigating.includes('?'), done.stopped], ['/next', false, undefined], markup);
    await page.waitForURL('**/next*');
    assert.equal(sent().length, 1);
  }
});

test('§9.6 HX-Redirect and HX-Refresh', async t => {
  let page = await open(t, '<button hx-post="/x">Go</button>', { routes: { ...NEXT, '/x': { headers: { 'HX-Redirect': '/next?token=abc' } } } });
  let done = (await leaving(page, 'run("it", { do: "press", label: "Go" });')).get('it');
  assertOk(done, ['POST /x 200']);
  assert.deepEqual([pathOf(done.navigating), done.navigating.includes('abc')], ['/next', false]);
  await page.waitForURL('**/next*');
  page = await open(t, '<button hx-post="/x">Go</button>', { routes: { '/x': { headers: { 'HX-Refresh': 'true' } } } });
  done = (await leaving(page, 'run("it", { do: "press", label: "Go" });')).get('it');
  assertOk(done);
  assert.equal(pathOf(done.navigating), '/page');
});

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

test('§9.6 what isn\'t navigation: a fragment, method="dialog", and a boosted link', async t => {
  const page = await open(t, `<a href="#part">Jump</a><p id="part">x</p><dialog open aria-label="D"><form method="dialog"><button>Close</button></form></dialog>
    <div hx-boost:inherited="true"><a href="/boosted" hx-target="#part">Boosted</a></div><button hx-post="/x">Go</button>`, { routes: { '/boosted': 'New' }, config: '{"history": false}' });
  const done = await act(page, { do: 'follow', label: 'Jump' }, press('Close'), { do: 'follow', label: 'Boosted' }, press('Go'));
  assertOk(done, ['GET /boosted 200', 'POST /x 204']);
  assert.equal(done.navigating, undefined);
});

test('§9.6 a link whose default a page script prevents isn\'t navigation either', async t => {
  const page = await open(t, '<a id="a" href="/next">Go</a>', { scripts: { '/stop.js': 'document.addEventListener("click", e => e.preventDefault());' } });
  const done = await act(page, { do: 'follow', label: 'Go' });
  assertOk(done);
  assert.deepEqual([done.navigating, await settled(page)], [undefined, []]);
});

/** What the browser does when the document comes back from its back/forward cache. */
const comeBack = page => page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });

test('§9.6 pageshow with persisted: questions and held requests are dropped, every call ends, and the next one runs', async t => {
  const page = await openAsking(t, '<button hx-post="/x" hx-confirm="Sure?">Go</button><button hx-post="/y">Next</button>', { exposed: true });
  // The first is being asked about, and the second is queued behind it before the question opens.
  await page.evaluate(() => {
    const run = label => htmx.handrail.act({ steps: [{ do: 'press', label }, { do: 'press', label: 'Next' }] });
    window.both = Promise.all([run('Go'), run('Next')]);
  });
  await question(page);
  await comeBack(page);
  const [first, second] = await page.evaluate(() => window.both);
  assert.deepEqual([codeOf(first), codeOf(second), await page.evaluate(() => window.withdrawn)], ['aborted/not-done', 'aborted/not-done', 1]);
  await answer(page, true); // too late
  assert.deepEqual([await settled(page), (await snapshot(page)).waitingFor], [[], null]);
  assertOk(await act(page, press('Next')), ['POST /y 204']);
});

test('§9.6 pageshow with persisted: a request already sent stays linked, as a late one', async t => {
  const slow = gate();
  const page = await open(t, '<button hx-post="/x" hx-swap="none">Go</button>', { scripts: { '/events.js': EVENTS }, routes: { '/x': async () => { await slow.opened; return ''; } } });
  await begin(page, press('Go'));
  await pause(page, 50);
  await comeBack(page);
  assert.equal(codeOf(await result(page)), 'aborted/unknown');
  slow.open();
  await page.waitForFunction(() => window.heard.some(([name]) => name === 'late'));
  assert.equal(await page.evaluate(() => window.heard.find(([name]) => name === 'late')[1].ok), true);
});

test('§9.6 a pageshow that isn\'t persisted changes nothing', async t => {
  const page = await openAsking(t, '<button hx-post="/x" hx-confirm="Sure?">Go</button>');
  await begin(page, press('Go'));
  await question(page);
  await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false })); });
  await answer(page, true);
  assertOk(await result(page));
});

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
