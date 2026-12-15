// What a step waits for: events htmx ignored don't count, a person's own changes stay theirs, and js: values are waited
// for before the next step runs (§9.1, §9.3, §10.3).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { marks, open, requests } from './helpers.mjs';
import { act, answer, begin, codeOf, openAsking, pause, press, question, ready, result, settled } from './acting.mjs';

const REFUSE = { '/rule.js': 'htmx.handrail.use({ allow: ({ request }) => !request });' };
// Trigger filters and js: values under script-src 'self', as a page would give them.
const CTRL = `htmx.registerExtension('run', { init: api => api.initSecurity(null,
  function (...args) { return (...values) => Boolean(values[args.indexOf('ctrlKey')]); }, null) });`;
const LATER = `htmx.registerExtension('run', { init: api => api.initSecurity(null, null, function () {
  return () => new Promise((done, fail) => setTimeout(() => window.jsFails ? fail(new Error('no')) : done({ a: 1 }), 80)); }) });`;
const mark = path => requests().find(one => one.path === path)?.headers['hx-handrail'] ?? null;

test('§9.3 an event that a trigger filter turned away leaves the person\'s own next one alone, with or without a delay', async t => {
  for (const delay of [' delay:300ms', '']) {
    const page = await open(t, `<button id="b" hx-post="/ctrl" hx-trigger="click[ctrlKey]${delay}" hx-swap="none">Act</button>`,
      { scripts: { '/run.js': CTRL, ...REFUSE } });
    await begin(page, press('Act'));
    await pause(page, 50);
    await page.click('#b', { modifiers: ['Control'] });
    assert.equal(codeOf(await result(page)), 'ok');
    await pause(page, 350);
    assert.deepEqual([await settled(page), mark('/ctrl')], [['POST /ctrl'], null], delay || 'no delay');
  }
});

test('§9.3 a click that never reached a delayed trigger leaves the person\'s submit alone', async t => {
  const page = await open(t, '<form hx-post="/save" hx-trigger="click delay:400ms, submit" hx-swap="none"><button id="inert" type="button">Inert</button><button id="sub">Save</button></form>',
    { scripts: { ...REFUSE, ...ready("inert.addEventListener('click', e => e.stopPropagation());") } });
  await begin(page, press('Inert'));
  await pause(page, 50);
  await page.click('#sub');
  assert.equal(codeOf(await result(page)), 'ok');
  await pause(page, 100);
  assert.deepEqual([await settled(page), mark('/save')], [['POST /save'], null]);
});

test('§9.3 a person\'s file or range change straight after a step is theirs, and the agent\'s own set is not', async t => {
  const page = await openAsking(t, '<button type="button">Plain</button><input id="f" type="file" name="f" hx-post="/file" hx-swap="none" hx-handrail:confirm="Upload?">'
    + '<input id="r" aria-label="Level" type="range" name="r" value="10" hx-post="/range" hx-swap="none" hx-handrail:confirm="Level?">'
, { scripts: REFUSE });
  for (const [path, person] of [
    ['/file', () => page.setInputFiles('#f', fileURLToPath(import.meta.url))],
    ['/range', () => page.click('#r', { position: { x: 80, y: 5 } })]
  ]) {
    assert.equal(codeOf(await act(page, press('Plain'))), 'ok');
    await person();
    await pause(page, 150);
    assert.deepEqual([await page.evaluate(() => window.asked.length), (await settled(page)).some(line => line.startsWith(`POST ${path}`)), mark(path)], [0, true, null], path);
  }
  // The page's rule refuses what the agent's own change would send.
  assert.equal(codeOf(await act(page, { do: 'set', label: 'Level', value: '80' })), 'refused/not-done');
});

test('§9.1 a js: value is waited for: the next step runs only after the question, as with plain values', async t => {
  for (const vals of ['js:{a: 1}', '{"a": 1}']) {
    const page = await openAsking(t, `<button hx-post="/pay" hx-vals='${vals}' hx-swap="none" hx-handrail:confirm="Pay?">Pay</button><button hx-post="/s2" hx-swap="none">Next</button>`,
      { scripts: { '/run.js': LATER } });
    await begin(page, press('Pay'), press('Next'));
    assert.equal((await question(page)).sentence, 'Pay?');
    assert.deepEqual(await settled(page), [], vals);
    await answer(page, false);
    assert.deepEqual([codeOf(await result(page)), await settled(page)], ['declined/not-done', []], vals);
  }
});

test('§9.1 a set held for a js: value isn\'t sent by the next step before its question', async t => {
  for (const yes of [false, true]) {
    const page = await openAsking(t, '<form hx-post="/submit" hx-swap="none"><input name="qty" aria-label="Qty" value="1" hx-post="/save" hx-vals="js:{a: 1}" hx-swap="none" hx-handrail:confirm="Save?"><button>Submit</button></form>',
      { scripts: { '/run.js': LATER } });
    await begin(page, { do: 'set', label: 'Qty', value: '99' }, press('Submit'));
    await question(page);
    assert.deepEqual(await settled(page), []);
    await answer(page, yes);
    assert.equal(codeOf(await result(page)), yes ? 'ok' : 'declined/not-done');
    assert.deepEqual(await settled(page), yes ? ['POST /save qty=99&a=1', 'POST /submit qty=99'] : []);
  }
});

test('§10.3 a boosted link with js: headers is asked about, and a js: value that fails ends the wait', async t => {
  let page = await openAsking(t, '<form hx-boost:inherited="true" hx-handrail:confirm="Danger?"><a href="/x" hx-headers="js:{a: 1}">Cancel</a></form>',
    { scripts: { '/run.js': LATER } });
  await begin(page, { do: 'follow', label: 'Cancel' });
  assert.equal((await question(page)).sentence, 'Danger?');
  await answer(page, false);
  assert.deepEqual([codeOf(await result(page)), await settled(page)], ['declined/not-done', []]);
  page = await open(t, '<button hx-post="/pay" hx-vals="js:{a: 1}" hx-swap="none">Pay</button>',
    { scripts: { '/run.js': LATER + 'window.jsFails = true;' }, allow: /./ });
  const from = Date.now();
  await act(page, press('Pay'));
  assert.ok(Date.now() - from < 2000, `${Date.now() - from} ms`);
  assert.deepEqual([await settled(page), marks().length], [[], 1]);
});
