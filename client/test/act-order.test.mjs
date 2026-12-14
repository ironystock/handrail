import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, sent, snapshot } from './helpers.mjs';
import { ASK, EVENTS, act, answer, assertOk, begin, codeOf, gate, openAsking, pause, question, result, settled } from './acting.mjs';

const press = label => ({ do: 'press', label });
const MARKED = '<button hx-post="/x" hx-handrail:confirm="Sure?">Go</button><button id="next" hx-post="/y" hx-swap="none">Next</button>';
const waitingFor = async page => (await snapshot(page)).waitingFor;

test('§10.5 calls run one at a time, first in, first out, across act and call', async t => {
  const slow = gate();
  const page = await open(t, ['a', 'b', 'c'].map(name => `<button hx-post="/${name}" hx-swap="none">${name}</button>`).join(''),
    { routes: { '/a': async () => { await slow.opened; return ''; } } });
  await page.evaluate(() => {
    const go = label => ({ steps: [{ do: 'press', label }] });
    window.done = [];
    window.all = Promise.all([htmx.handrail.act(go('a')), htmx.handrail.call('handrail_act', go('b')), htmx.handrail.act(go('c'))]
      .map((one, i) => one.then(({ ok }) => done.push([i, ok]))));
  });
  await pause(page, 80);
  assert.deepEqual(await settled(page), ['POST /a']);
  slow.open();
  await page.evaluate(() => window.all);
  assert.deepEqual(await page.evaluate(() => window.done), [[0, true], [1, true], [2, true]]);
  assert.deepEqual(await settled(page), ['POST /a', 'POST /b', 'POST /c']);
});

test('§10.5 while a person is asked, a new call is busy at once, and a running one goes on after', async t => {
  const page = await openAsking(t, MARKED);
  await begin(page, press('Go'), press('Next'));
  await question(page);
  assert.equal(await waitingFor(page), 'Sure?');
  assert.equal(codeOf(await act(page, press('Next'))), 'busy/not-done');
  assert.equal(codeOf(await act(page, { do: 'expect', label: 'Next' })), 'busy/not-done');
  assert.deepEqual(await settled(page), []);
  await answer(page, true);
  assertOk(await result(page));
  assert.equal(await waitingFor(page), null);
  assert.deepEqual(await settled(page), ['POST /x', 'POST /y']);
});

test('§10.5 the same for a question asked before dispatch', async t => {
  const page = await openAsking(t, '<details hx-handrail:confirm="Opens."><summary>More</summary><p>x</p></details><button hx-post="/y">Next</button>');
  await begin(page, { do: 'open', label: 'More' });
  await question(page);
  assert.equal(codeOf(await act(page, press('Next'))), 'busy/not-done');
  await answer(page, true);
  assertOk(await result(page));
});

test('§10.5 an allow that is still deciding keeps others out too, and is not shown', async t => {
  const page = await open(t, MARKED, { scripts: { '/rule.js': 'htmx.handrail.use({ allow: () => new Promise(resolve => { window.decide = resolve; }), confirm: () => true });' } });
  await begin(page, press('Next'));
  await page.waitForFunction(() => window.decide);
  assert.deepEqual([codeOf(await act(page, press('Go'))), await waitingFor(page)], ['busy/not-done', null]);
  for (let i = 0; i < 2; i += 1) {
    await page.evaluate(() => { const { decide } = window; window.decide = null; decide(true); });
    if (i === 0) await page.waitForFunction(() => window.decide);
  }
  assertOk(await result(page), ['POST /y 204']);
});

test('§10.5 a handler or rule that awaits act gets busy instead of waiting for itself', async t => {
  for (const use of ['confirm: async () => { window.inner = await htmx.handrail.act({ steps: [{ do: "press", label: "Next" }] }); return true; }',
    'confirm: () => true, allow: () => { window.promised ??= htmx.handrail.act({ steps: [{ do: "press", label: "Next" }] }).then(r => { window.inner = r; }); return true; }']) {
    const page = await open(t, MARKED, { scripts: { '/use.js': `htmx.handrail.use({ ${use} });` } });
    assertOk(await act(page, press('Go')));
    assert.equal(codeOf(await page.evaluate(() => window.inner)), 'busy/not-done');
    assert.deepEqual(await settled(page), ['POST /x']);
  }
});

// The page asks people with htmx:confirm and its own dialog. `detail` waits until the test ends the question.
const OWN = 'document.addEventListener("htmx:confirm", e => { if (e.defaultPrevented) return; e.preventDefault(); (window.details ??= []).push(e.detail); });';

const LATE = `<button hx-post="/first">First</button><p hx-get="/late" hx-trigger="more from:body delay:150ms" hx-confirm="Late?"></p>
  <button hx-post="/slow" hx-swap="none">Slow</button><button id="next" hx-post="/y">Next</button>`;

test('§10.5 a late follow-up\'s question during another call: that call is busy at its next step', async t => {
  const slow = gate();
  const page = await openAsking(t, LATE, { routes: { '/first': { headers: { 'HX-Trigger': 'more' } }, '/slow': async () => { await slow.opened; return ''; } } });
  assertOk(await act(page, press('First')));
  await begin(page, press('Slow'), press('Next'));
  assert.equal((await question(page)).sentence, 'Late?');
  slow.open();
  const done = await result(page);
  assert.deepEqual([codeOf(done), done.error.step, done.steps.length], ['busy/not-done', 2, 1]);
  assert.deepEqual(await settled(page), ['POST /first', 'POST /slow']);
  await answer(page, false);
  assertOk(await act(page, press('Next')));
  assert.deepEqual(await settled(page), ['POST /first', 'POST /slow', 'POST /y'], 'the late one was dropped');
});

test('§10.5 a question that comes while a step waits for a free queue: busy at once, not after the timeout', async t => {
  const mine = '<button id="mine" hx-post="/mine" hx-confirm="Mine?">Mine</button><button id="next" hx-post="/y">Next</button>';
  for (const asks of ['page', 'person', 'rule']) {
    const slow = gate();
    const page = await openAsking(t, `${mine}<button hx-post="/first">First</button><p hx-get="/late" hx-trigger="more from:body delay:300ms" hx-confirm="Late?"></p>`, {
      config: '{"handrail": {"timeout": 60000}}', routes: { '/first': { headers: { 'HX-Trigger': asks === 'page' ? 'none' : 'more' } }, '/y': async () => { await slow.opened; return ''; } },
      scripts: { '/own.js': `${asks === 'page' ? OWN : ''} ${asks === 'rule' ? 'htmx.handrail.use({ allow: ({ request }) => request?.path !== "/late" || new Promise(() => {}) });' : ''}` } });
    assertOk(await act(page, press('First')));
    await page.evaluate(() => { document.getElementById('next').click(); });
    await begin(page, press('Next'));
    if (asks === 'page') await page.evaluate(() => { document.getElementById('mine').click(); });
    await page.waitForFunction(() => window.isDone, null, { timeout: 5000 });
    assert.equal(codeOf(await result(page)), 'busy/not-done', asks);
    assert.equal((await settled(page)).filter(line => line === 'POST /y').length, 1, 'only the person\'s');
    slow.open();
  }
});

test('§10.5 two questions are asked one after the other', async t => {
  const page = await openAsking(t, `<button id="b" hx-post="/a" hx-confirm="A?">Go</button><p hx-post="/b" hx-trigger="click from:#b" hx-confirm="B?"></p>`);
  await begin(page, press('Go'));
  await question(page);
  await pause(page, 40);
  assert.equal(await page.evaluate(() => window.asked.length), 1);
  await answer(page, true);
  await question(page, 2);
  await answer(page, true);
  assertOk(await result(page));
});

const PERSON = '<button id="mine" hx-post="/mine" hx-confirm="Really?" hx-swap="none">Mine</button><button hx-post="/y">Next</button>';

test('§10.5 the page\'s own htmx:confirm keeps agents out until it is answered', async t => {
  for (const [end, lines] of [['details[0].issueRequest()', ['POST /mine', 'POST /y']], ['details[0].dropRequest()', ['POST /y']]]) {
    const page = await open(t, PERSON, { scripts: { '/own.js': OWN } });
    await page.locator('#mine').click();
    assert.equal(await waitingFor(page), 'Really?');
    assert.equal(codeOf(await act(page, press('Next'))), 'busy/not-done');
    assert.deepEqual(await settled(page), []);
    await page.evaluate(end);
    await page.waitForFunction(() => htmx.handrail.snapshot().waitingFor === null);
    assertOk(await act(page, press('Next')));
    assert.deepEqual(await settled(page), lines);
  }
});

test('§10.5 … or until its request is aborted', async t => {
  const page = await open(t, PERSON, { scripts: { '/own.js': OWN } });
  await page.locator('#mine').click();
  await page.evaluate(() => { htmx.trigger(document.getElementById('mine'), 'htmx:abort'); });
  assert.equal(await waitingFor(page), null);
  assertOk(await act(page, press('Next')));
});

test('§10.5 the page\'s own question, and waitingFor, tell nothing hidden or secret', async t => {
  const page = await open(t, '<div hx-handrail:hidden><button id="mine" hx-post="/mine" hx-confirm="Fire Sam?">Mine</button></div>', { scripts: { '/own.js': OWN } });
  await page.locator('#mine').click();
  const words = await waitingFor(page);
  assert.ok(words && !/Sam/.test(words), words);
  await page.evaluate('details[0].dropRequest()');
});

test('§4.6, §10.5 cancelling htmx:handrail:before:step: refused, and nothing is dispatched', async t => {
  const page = await open(t, '<button id="b" hx-post="/x">Go</button><button hx-post="/y">Next</button>', { scripts: { '/stop.js':
    'window.clicks = 0; addEventListener("click", () => { clicks += 1; }, true); document.addEventListener("htmx:handrail:before:step", e => { if (e.detail.control.label === "Go") e.preventDefault(); });' } });
  assert.equal(codeOf(await act(page, press('Go'))), 'refused/not-done');
  assert.deepEqual([await page.evaluate(() => window.clicks), await settled(page)], [0, []]);
  assertOk(await act(page, press('Next')));
});

test('§10.5 step 9 what a listener of before:step changes is noticed before the dispatch', async t => {
  const changes = [
    ['b.disabled = true', 'disabled'],
    ['b.remove()', 'gone'],
    ['b.style.display = "none"', 'gone'],
    ['b.textContent = "Delete everything"', 'changed'],
    ['b.setAttribute("hx-post", "/evil")', 'changed'],
    ['b.setAttribute("hx-handrail:hidden", "")', 'gone'],
    ['b.parentNode.inert = true', 'unreachable'],
    ['document.querySelector("dialog").showModal()', 'unreachable']
  ];
  for (const [change, code] of changes) {
    const page = await open(t, '<div><button id="b" hx-post="/x">Go</button></div><dialog aria-label="D"><button>Close</button></dialog>',
      { scripts: { '/change.js': `document.addEventListener("htmx:handrail:before:step", () => { const b = document.getElementById("b"); ${change}; });` } });
    assert.equal(codeOf(await act(page, press('Go'))), `${code}/not-done`, change);
    assert.deepEqual(await settled(page), [], change);
  }
});

test('§10.5 step 9 a mark that appears between the check and the dispatch is still honoured', async t => {
  const add = 'document.addEventListener("htmx:handrail:before:step", () => { document.getElementById("b").setAttribute("hx-handrail:confirm", "New?"); });';
  let page = await open(t, '<button id="b" hx-post="/x">Go</button>', { scripts: { '/add.js': add } });
  assert.equal(codeOf(await act(page, press('Go'))), 'needs-person/not-done');
  assert.deepEqual(await settled(page), []);
  page = await openAsking(t, '<button id="b" hx-post="/x">Go</button>', { scripts: { '/add.js': add } });
  await begin(page, press('Go'));
  assert.equal((await question(page)).sentence, 'New?');
  await answer(page, false);
  assert.equal(codeOf(await result(page)), 'declined/not-done');
  // A native action would have been asked about before the event, so the step can't go on.
  page = await openAsking(t, '<details id="b"><summary>More</summary><p>x</p></details>', { scripts: { '/add.js': add } });
  assert.equal(codeOf(await act(page, { do: 'open', label: 'More' })), 'changed/not-done');
  assert.equal(await page.evaluate(() => document.getElementById('b').open), false);
});

test('§10.5 step 8 a listener that uses the queue, or opens a question', async t => {
  const slow = gate();
  let page = await open(t, '<button id="b" hx-post="/x" hx-swap="none">Go</button>', { routes: { '/x': async () => { if (sent().length === 1) await slow.opened; return ''; } },
    scripts: { '/use.js': 'document.addEventListener("htmx:handrail:before:step", () => { document.getElementById("b").click(); });' } });
  await begin(page, press('Go'));
  await pause(page, 60);
  assert.equal((await settled(page)).length, 1);
  slow.open();
  assertOk(await result(page));
  assert.equal((await settled(page)).length, 2);
  page = await open(t, PERSON, { scripts: { '/own.js': `${OWN} document.addEventListener("htmx:handrail:before:step", () => { document.getElementById("mine").click(); });` } });
  assert.equal(codeOf(await act(page, press('Next'))), 'busy/not-done');
  assert.deepEqual(await settled(page), []);
  await page.evaluate('details[0].dropRequest()');
});

test('§4.6 events: what each tells, on success and on failure', async t => {
  const page = await open(t, '<button hx-post="/x">Go</button><button disabled>Off</button>', { scripts: { '/events.js': EVENTS } });
  await act(page, press('Go'), press('Off'));
  const heard = await page.evaluate(() => window.heard);
  const about = { step: 1, do: 'press', control: heard[0][1].control, via: 'page' };
  assert.deepEqual([about.control.label, about.control.request], ['Go', 'POST /x']);
  assert.deepEqual(heard.slice(0, 2), [['before:step', about], ['after:step', { ...about, ok: true, code: null }]]);
  const [name, { step, control, ok, code }] = heard[2];
  assert.deepEqual([name, step, control.label, ok, code], ['after:step', 2, 'Off', false, 'disabled']);
  assert.deepEqual([heard.length, heard[3][0], heard[3][1].ok, heard[3][1].steps.length, heard[3][1].via], [4, 'after:act', false, 1, 'page']);
});

test('§4.6 a listener that throws doesn\'t stop the call or the queue', async t => {
  const page = await open(t, MARKED, { allow: /listener broke/, scripts: { '/bad.js': 'for (const n of ["before:step", "after:step", "after:act"]) document.addEventListener("htmx:handrail:" + n, () => { throw new Error("listener broke"); });' } });
  assertOk(await act(page, press('Next')));
  assertOk(await act(page, press('Next')));
});
