import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks, open, requests, sent } from './helpers.mjs';
import { EVENTS, act, assertOk, begin, gate, pause, result, settled } from './acting.mjs';

const go = { do: 'press', label: 'Go' };
const paths = done => done.steps.flatMap(step => step.requests.map(({ path, followUp }) => path + (followUp ? ' later' : '')));
const warned = done => done.steps.flatMap(step => (step.warnings ?? []).map(({ code }) => code));
/** Waits until the first request has its answer but the page isn't finished with it: the follow-up window is open. */
const windowOpen = page => page.waitForFunction(() => document.querySelector('.htmx-swapping'));
const SLOW_SWAP = 'hx-swap="innerHTML swap:400ms"';

test('§9.3 a step ends once the page shows the answer: swap delay, settle delay, out-of-band and partials', async t => {
  const page = await open(t, `<button hx-post="/x" hx-target="#a" hx-swap="innerHTML swap:120ms settle:80ms">Go</button>
    <p id="a"></p><p id="b">old</p><p id="c">old</p>`, {
    routes: { '/x': 'Main<p id="b" hx-swap-oob="true">oob</p><hx-partial hx-target="#c">partial</hx-partial>' } });
  const seen = await page.evaluate(async () => {
    await htmx.handrail.act({ steps: [{ do: 'press', label: 'Go' }] });
    return ['a', 'b', 'c'].map(id => document.getElementById(id).textContent).concat(document.querySelector('.htmx-settling, .htmx-request') === null);
  });
  assert.deepEqual(seen, ['Main', 'oob', 'partial', true]);
});

test('§9.3 hx-disable elements are enabled again before the next step', async t => {
  const page = await open(t, '<button hx-post="/x" hx-disable="this">Go</button>');
  assertOk(await act(page, go, go), ['POST /x 204', 'POST /x 204']);
});

test('§9.3 delay: the request that comes later is the step\'s own', async t => {
  const page = await open(t, '<label>Find <input name="q" hx-get="/find" hx-trigger="input changed delay:150ms" hx-target="#r"></label><p id="r" role="status"></p>',
    { routes: { '/find': ({ query }) => `Found ${query}` } });
  const done = await act(page, { do: 'set', label: 'Find', value: 'atlas' });
  assertOk(done, ['GET /find 200']);
  assert.deepEqual([paths(done), done.messages], [['/find'], ['Found q=atlas']]);
});

test('§9.3 throttle: a second step waits for the request that the throttle holds back', async t => {
  const page = await open(t, '<button hx-post="/x" hx-trigger="click throttle:250ms">Go</button>');
  const done = await act(page, go, go);
  assertOk(done, ['POST /x 204', 'POST /x 204']);
  assert.deepEqual(marks(), ['agent', 'agent']);
});

test('§9.1 js: values make htmx configure the request later, and it is still linked', async t => {
  const page = await open(t, '<button hx-post="/x" hx-vals="js:{a: 1}">Go</button>', { scripts: {
    '/run.js': `htmx.registerExtension('run', { init: api => api.initSecurity(null, null, function () {
      return () => new Promise(done => setTimeout(done, 30, { a: 1 })); }) });` } });
  await act(page, go);
  await pause(page, 60);
  assert.deepEqual([await settled(page), marks()[0]], [['POST /x a=1'], 'agent']);
});

test('§9.1 HX-Trigger, from:body and a chain of follow-ups: all linked, waited for and marked', async t => {
  const page = await open(t, `<button hx-post="/x" hx-target="#t">Go</button><p id="t"></p>
    <ul hx-get="/list" hx-trigger="refresh from:body"></ul><p hx-get="/count" hx-trigger="counted from:body"></p>`, {
    routes: { '/x': { headers: { 'HX-Trigger': 'refresh' }, body: 'ok' }, '/list': { headers: { 'HX-Trigger': '{"counted": {"n": 1}}' }, body: '<li>1</li>' }, '/count': '1' } });
  const done = await act(page, go);
  assertOk(done);
  assert.deepEqual(paths(done), ['/x', '/list later', '/count later']);
  assert.deepEqual(marks(), ['agent', 'agent', 'agent']);
});

test('§9.1 HX-Location, and load in new content: follow-ups', async t => {
  const page = await open(t, '<button hx-post="/x">Go</button><button hx-post="/y" hx-target="#t">Second</button><p id="t"></p>', {
    routes: { '/x': { headers: { 'HX-Location': '{"path": "/there", "target": "#t"}' } }, '/there': 'Arrived', '/y': '<i hx-get="/loaded" hx-trigger="load">…</i>', '/loaded': 'Loaded' } });
  let done = await act(page, go);
  assertOk(done);
  assert.deepEqual([paths(done), warned(done)], [['/x', '/there later'], []]);
  done = await act(page, { do: 'press', label: 'Second' });
  assert.deepEqual(paths(done), ['/y', '/loaded later']);
  assert.deepEqual(marks(), Array(4).fill('agent'));
  assert.equal(await page.textContent('#t'), 'Loaded');
});

test('§9.1 a script that answers the dispatch with a request of its own is linked; one that waits first isn\'t', async t => {
  const page = await open(t, '<button type="button">Go</button>', { scripts: { '/own.js': `addEventListener('click', async () => {
    htmx.ajax('POST', '/now', { swap: 'none' });
    await new Promise(done => setTimeout(done, 20));
    htmx.ajax('POST', '/after', { swap: 'none' });
  });` } });
  assert.deepEqual(paths(await act(page, go)), ['/now']);
  await pause(page, 80);
  await settled(page);
  assert.deepEqual(requests().slice(0, 2).map(({ path, headers }) => [path, headers['hx-handrail']]), [['/now', 'agent'], ['/after', undefined]]);
});

test('§9.1 late: a delayed follow-up comes after the step, keeps the header, and is reported as an event', async t => {
  const page = await open(t, '<button hx-post="/x">Go</button><p hx-get="/list" hx-trigger="refresh from:body delay:150ms"></p>', {
    scripts: { '/events.js': EVENTS }, routes: { '/x': { headers: { 'HX-Trigger': 'refresh' } }, '/list': { status: 200, body: 'ok', headers: { 'HX-Handrail-Result': '{"message":"Listed."}' } } } });
  assert.deepEqual(paths(await act(page, go)), ['/x']);
  await page.waitForFunction(() => window.heard.some(([name]) => name === 'late'));
  const detail = await page.evaluate(() => window.heard.find(([name]) => name === 'late')[1]);
  assert.deepEqual({ ...detail, cancelled: undefined }, { request: { method: 'GET', path: '/list', status: 200, result: { message: 'Listed.' }, followUp: true },
    ok: true, code: null, via: 'page', cancelled: undefined });
  assert.deepEqual(marks(), ['agent', 'agent']);
});

test('§9.5 follow-up-pending, §9.4 follow-up-failed: the step still succeeds', async t => {
  const slow = gate();
  const page = await open(t, `<button hx-post="/x">Go</button><button hx-post="/y">Bad</button>
    <p hx-get="/list" hx-trigger="refresh from:body"></p><p hx-get="/404" hx-trigger="other from:body"></p>`, {
    config: '{"handrail": {"timeout": 300}}', allow: /status of/, scripts: { '/events.js': EVENTS },
    routes: { '/x': { headers: { 'HX-Trigger': 'refresh' } }, '/y': { headers: { 'HX-Trigger': 'other' } }, '/404': { status: 404 },
      '/list': async () => { await slow.opened; return 'ok'; } } });
  let done = await act(page, go);
  assertOk(done);
  assert.deepEqual(warned(done), ['follow-up-pending']);
  slow.open();
  await page.waitForFunction(() => window.heard.some(([name, detail]) => name === 'late' && detail.ok));
  done = await act(page, { do: 'press', label: 'Bad' });
  assertOk(done);
  assert.deepEqual(warned(done), ['follow-up-failed']);
  assert.match(done.steps[0].warnings[0].message, /http/);
});

test('§9.1 polls run alongside: never waited for, never marked, and an inherited failure isn\'t the step\'s', async t => {
  const slow = gate();
  const page = await open(t, `<button hx-post="/x" hx-target="#t" ${SLOW_SWAP}>Go</button><p id="t"></p><p hx-get="/poll" hx-trigger="every 50ms"></p>
    <p hx-get="/stuck" hx-trigger="every 70ms"></p>`, { routes: { '/x': 'Done', '/poll': { status: 500 }, '/stuck': async () => { await slow.opened; return ''; } }, allow: /status of/ });
  await page.waitForFunction(() => document.querySelectorAll('.htmx-request').length > 0);
  const done = await act(page, go);
  assertOk(done);
  assert.deepEqual([paths(done), warned(done)], [['/x'], []]);
  const polled = requests().filter(({ path }) => path === '/poll');
  assert.ok(polled.length > 3, 'some polls fell in the follow-up window');
  assert.ok(requests().every(({ path, headers }) => (headers['hx-handrail'] === 'agent') === (path === '/x')));
  slow.open();
});

const PERSON = `<button hx-post="/x" hx-target="#t" ${SLOW_SWAP}>Go</button><p id="t"></p>
  <form hx-post="/person-save"><label>Note <input name="n"></label><button id="save">Save mine</button></form>
  <input id="search" name="q" hx-get="/person-search" hx-trigger="input changed">
  <a id="link" href="/person-link" hx-get="/person-link" hx-swap="none">Mine</a>
  <button id="relay" type="button">Relay</button><label><input type="checkbox" id="box" hx-post="/person-box" hx-trigger="click"> Box</label>
  <button id="slow" type="button" hx-post="/person-delayed" hx-trigger="click delay:80ms" hx-swap="none">Slow</button>`;

test('§9.1, §12 a person saving, typing and clicking in the follow-up window isn\'t taken for the agent', async t => {
  const body = gate(); // the window is open from the answer's headers until its body has been swapped
  const page = await open(t, PERSON, { routes: { '/x': { body: body.opened.then(() => 'Done') } }, scripts: { '/rule.js': `
    window.ruled = [];
    htmx.handrail.use({ allow: ({ request }) => { if (request) ruled.push(request.path); return request?.path === '/x' || !request; } });
    addEventListener('click', e => { if (e.target.id === 'relay') htmx.ajax('POST', '/person-relay', { swap: 'none' }); });
    addEventListener('htmx:before:request', e => { if (e.detail.ctx.request.action === '/x') window.ctx = e.detail.ctx; });` } });
  await begin(page, go);
  await page.waitForFunction(() => window.ctx?.response);
  await page.click('#save');
  await page.locator('[name=n]').press('Enter');
  await page.locator('#search').pressSequentially('ab');
  await page.click('#link');
  await page.click('#relay');
  await page.click('#box');
  await page.click('#slow');
  await pause(page, 150); // its request comes when the click is long over
  assert.equal(await page.evaluate(() => window.isDone), false, 'all of that happened inside the window');
  body.open();
  const done = await result(page);
  assertOk(done, ['POST /x 200']);
  await settled(page);
  const theirs = requests().filter(({ path }) => path.startsWith('/person'));
  assert.deepEqual([...new Set(theirs.map(({ path }) => path))].sort(),
    ['/person-box', '/person-delayed', '/person-link', '/person-relay', '/person-save', '/person-search']);
  assert.ok(theirs.every(({ headers }) => !('hx-handrail' in headers)), 'none carries the header');
  assert.deepEqual(await page.evaluate(() => window.ruled), ['/x'], 'and the rule was asked about none of them');
});

test('§9.1 in the window, a script\'s click(), requestSubmit() and typed-looking input are the agent\'s', async t => {
  const page = await open(t, PERSON, { routes: { '/x': 'Done' }, scripts: { '/script.js': `
    document.addEventListener('htmx:after:request', e => { if (e.detail.ctx.request.action !== '/x') return;
      save.click(); box.click(); search.value = 'z'; search.dispatchEvent(new InputEvent('input', { bubbles: true })); });` } });
  const done = await act(page, go);
  assertOk(done);
  assert.deepEqual(paths(done).sort(), ['/person-box later', '/person-save later', '/person-search later', '/x']);
  assert.deepEqual(new Set(marks()), new Set(['agent']));
});

test('§9.1 a history restore in the window is the page\'s', async t => {
  const page = await open(t, `<button hx-post="/x" hx-target="#t" ${SLOW_SWAP}>Go</button><p id="t"></p>`, { routes: { '/x': 'Done', '/old': '<p>old</p>' } });
  await page.evaluate(() => { history.replaceState({ htmx: true }, '', '/old'); history.pushState({ htmx: true }, '', '/page'); });
  await begin(page, go);
  await windowOpen(page);
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => location.pathname === '/old');
  assertOk(await result(page), ['POST /x 200']);
  await pause(page, 50);
  await settled(page);
  assert.deepEqual(requests().filter(({ path }) => path === '/old').map(({ headers }) => [headers['hx-history-restore-request'], headers['hx-handrail']]), [['true', undefined]]);
});

test('§9.1 a dialog or popover that a step or its answer closes: the request on its event is linked', async t => {
  const page = await open(t, `<button type="button" id="open">Open</button><button hx-post="/x">Go</button>
    <dialog id="d" hx-post="/closed" hx-trigger="close">Hi</dialog><div popover id="p" hx-post="/toggled" hx-trigger="toggle">Pop</div>
    <button type="button" id="flash">Flash</button>`, {
    routes: { '/x': { headers: { 'HX-Trigger': 'close-it' } } }, scripts: { '/d.js': `
      addEventListener('click', e => { if (e.target.id === 'open') d.show(); if (e.target.id === 'flash') { p.showPopover(); p.hidePopover(); } });
      addEventListener('close-it', () => d.close());` } });
  assertOk(await act(page, { do: 'press', label: 'Open' }));
  assert.deepEqual(paths(await act(page, go)), ['/x', '/closed later']);
  assert.deepEqual(paths(await act(page, { do: 'press', label: 'Flash' })), ['/toggled'], 'it looks unchanged, and still sends toggle');
  assert.deepEqual(new Set(marks()), new Set(['agent']));
});

test('§9.1 a malformed HX-Trigger doesn\'t leave the window open for good', async t => {
  const page = await open(t, `<button hx-post="/x">Go</button><select id="s" hx-post="/person"><option>a</option><option>b</option></select>`, {
    config: '{"handrail": {"timeout": 200}}', allow: /./, routes: { '/x': { headers: { 'HX-Trigger': '{a:{{' } } } });
  await act(page, go);
  await page.selectOption('#s', 'b');
  await settled(page);
  assert.equal(requests().find(({ path }) => path === '/person').headers['hx-handrail'], undefined);
});

test('§9.1 without the window, a person\'s change is never the agent\'s', async t => {
  const page = await open(t, '<button hx-post="/x">Go</button><select id="s" hx-post="/person"><option>a</option><option>b</option></select>');
  await act(page, go);
  await page.selectOption('#s', 'b');
  await settled(page);
  assert.deepEqual([sent()[1], marks()[1]], ['POST /person', null]);
});
