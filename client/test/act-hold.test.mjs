import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks, open, requests, sent, swap } from './helpers.mjs';
import { act, answer, assertOk, begin, cancel, codeOf, gate, openAsking, pause, question, result, settled } from './acting.mjs';

const press = label => ({ do: 'press', label });
const MARKED = '<button hx-post="/x" hx-vals=\'{"a": "1"}\' hx-target="#t" hx-handrail:confirm="Sure?">Go</button><p id="t"></p>';
/** Runs a marked press through to a yes. */
async function approve(page, step = press('Go')) {
  await begin(page, step);
  await question(page);
  await answer(page, true);
  return result(page);
}

const rows = names => names.map(([id, name]) => `<tr id="m${id}"><td>${name}</td><td><button hx-post="/m/${id}" hx-target="closest tr" hx-swap="outerHTML"
  hx-handrail:confirm="Removes ${name}.">Remove</button></td></tr>`).join('');

test('§10.3 rows re-rendered during a hold: what was approved is sent, with a warning if it has nowhere to land', async t => {
  const page = await openAsking(t, `<table><tbody id="b">${rows([[1, 'Sam'], [2, 'Alex']])}</tbody></table>`, {
    routes: { '/rows': rows([[2, 'Alex'], [3, 'Jo']]), '/same': rows([[1, 'Sam'], [2, 'Alex']]), '/m/1': '<tr><td>Removed</td></tr>', '/m/2': '<tr id="m2"><td>Removed</td></tr>' } });
  await begin(page, { ...press('Remove'), row: 'Sam' });
  assert.equal((await question(page)).sentence, 'Removes Sam.');
  await swap(page, '/rows', '#b', 'innerHTML');
  await answer(page, true);
  let done = await result(page);
  assertOk(done, ['POST /m/1 200']);
  assert.deepEqual(done.steps[0].warnings.map(({ code }) => code), ['detached']);
  // With row ids, a morph keeps the row, its button and the target.
  await swap(page, '/same', '#b', 'innerHTML');
  await begin(page, { ...press('Remove'), row: 'Alex' });
  await question(page, 2);
  await swap(page, '/rows', '#b', 'innerMorph');
  await answer(page, true);
  done = await result(page);
  assertOk(done, ['POST /m/2 200']);
  assert.equal(done.steps[0].warnings, undefined);
  assert.equal(await page.textContent('#m2'), 'Removed');
});

test('§10.3 step 3 a morph that hands the held button to another row: the right request, and a warning', async t => {
  const plain = names => names.map(([id, name]) => `<tr><td>${name}</td><td><button hx-post="/m/${id}" hx-target="closest tr" hx-swap="outerHTML" hx-handrail:confirm="Removes ${name}.">Remove</button></td></tr>`).join('');
  const page = await openAsking(t, `<table><tbody id="b">${plain([[1, 'Sam'], [2, 'Alex']])}</tbody></table>`, {
    routes: { '/rows': plain([[9, 'New'], [1, 'Sam'], [2, 'Alex']]), '/m/2': '<tr><td>Removed</td></tr>' } });
  await begin(page, { ...press('Remove'), row: 'Alex' });
  assert.equal((await question(page)).sentence, 'Removes Alex.');
  await swap(page, '/rows', '#b', 'innerMorph');
  await answer(page, true);
  const done = await result(page);
  assertOk(done);
  assert.deepEqual([done.steps[0].requests[0].path, done.steps[0].warnings.map(({ code }) => code)], ['/m/2', ['detached']]);
});

const PLAN = `<label>Plan <select id="p" name="plan" hx-post="/plan" hx-swap="none" hx-handrail:confirm="Changes the plan."><option>free</option><option>paid</option></select></label>`;
const paid = { do: 'set', label: 'Plan', value: 'paid' };
const value = page => page.inputValue('#p');

test('§8.2 a held set: the old value comes back, and the new one after a yes, both without events', async t => {
  const page = await openAsking(t, PLAN, { scripts: { '/seen.js': 'window.seen = []; for (const n of ["input", "change"]) addEventListener(n, e => seen.push(n), true);' } });
  await begin(page, paid);
  assert.deepEqual((await question(page)).entries, [{ label: 'Plan', name: 'plan', value: 'paid', setByAgent: true }]);
  assert.equal(await value(page), 'free');
  await answer(page, true);
  assertOk(await result(page), ['POST /plan 204']);
  assert.deepEqual([await value(page), await settled(page)], ['paid', ['POST /plan plan=paid']]);
  assert.deepEqual(await page.evaluate(() => window.seen), ['input', 'change']);
});

test('§8.2 after a no, a timeout, a cancel or a rule\'s refusal the old value stays', async t => {
  let page = await openAsking(t, PLAN);
  await begin(page, paid);
  await question(page);
  await answer(page, false);
  assert.equal(codeOf(await result(page)), 'declined/not-done');
  assert.equal(await value(page), 'free');
  page = await openAsking(t, PLAN);
  await begin(page, paid);
  await question(page);
  await cancel(page);
  await result(page);
  assert.equal(await value(page), 'free');
  page = await open(t, PLAN, { scripts: { '/rule.js': 'htmx.handrail.use({ allow: ({ request }) => !request, confirm: () => true });' } });
  assert.equal(codeOf(await act(page, paid)), 'refused/not-done');
  assert.deepEqual([await value(page), await settled(page)], ['free', []]);
});

test('§8.2 a text field, a checkbox and radio buttons come back too, and a delayed request as soon as it is held', async t => {
  const page = await openAsking(t, `<section hx-handrail:confirm="Sure?"><label>Name <input id="n" name="n" value="old" hx-post="/n" hx-trigger="input delay:80ms"></label>
    <label>On <input type="checkbox" id="c" name="c" hx-post="/c"></label>
    <fieldset hx-post="/r" hx-trigger="change"><legend>Size</legend><label><input type="radio" name="r" id="r1" value="s" checked> S</label><label><input type="radio" name="r" id="r2" value="l"> L</label></fieldset></section>`);
  const state = () => page.evaluate(() => [n.value, c.checked, r1.checked, r2.checked]);
  const before = ['old', false, true, false];
  for (const [i, step] of [{ label: 'Name', value: 'new' }, { label: 'On', value: true }, { label: 'Size', value: 'L' }].entries()) {
    await begin(page, { do: 'set', ...step });
    await question(page, i + 1);
    assert.deepEqual(await state(), before, step.label);
    await answer(page, false);
    await result(page);
    assert.deepEqual(await state(), before, step.label);
  }
});

test('§8.2 what the person types during the hold is never overwritten', async t => {
  for (const yes of [true, false]) {
    const page = await openAsking(t, '<label>Name <input id="p" name="n" value="old" hx-post="/n" hx-trigger="change" hx-handrail:confirm="Sure?"></label>');
    await begin(page, { do: 'set', label: 'Name', value: 'agent' });
    await question(page);
    await page.locator('#p').fill('person');
    await answer(page, yes);
    await result(page);
    assert.equal(await value(page), 'person');
    assert.equal(sent()[0], yes ? 'POST /n n=agent' : undefined);
  }
});

test('§8.2 polls during a hold send the old value, and a poll that waited behind it is cancelled after a yes', async t => {
  const markup = `<form id="f" aria-label="F" hx-post="/save" hx-swap="none" hx-trigger="change, every 60ms"><label>Plan <select id="p" name="plan" hx-handrail:confirm="Changes the plan."><option>free</option><option>paid</option></select></label></form>
    <div hx-get="/other" hx-include="#p" hx-trigger="every 60ms" hx-swap="none"></div>`;
  for (const yes of [true, false]) {
    const page = await openAsking(t, markup);
    await begin(page, paid);
    await question(page);
    const before = sent().length;
    await pause(page, 200);
    const during = sent().slice(before);
    assert.ok(during.length > 1 && during.every(line => line === 'GET /other?plan=free'), during.join());
    await answer(page, yes);
    const done = await result(page);
    await pause(page, 150);
    await page.evaluate(() => document.body.replaceChildren());
    const saves = requests().slice(before).filter(({ path }) => path === '/save').map(({ body }) => body);
    if (yes) {
      assertOk(done);
      assert.deepEqual(new Set(saves), new Set(['plan=paid']), 'the stale poll would have undone it');
    } else assert.deepEqual(new Set(saves), new Set(['plan=free']), 'after a no the poll goes on as it was');
  }
});

test('§10.3 a follow-up that is held doesn\'t touch the field', async t => {
  const page = await openAsking(t, `<label>Plan <select id="p" name="plan" hx-post="/plan" hx-swap="none"><option>free</option><option>paid</option></select></label>
    <p hx-get="/more" hx-trigger="more from:body" hx-confirm="More?"></p>`, { routes: { '/plan': { headers: { 'HX-Trigger': 'more' } } } });
  await begin(page, paid);
  await question(page);
  assert.equal(await value(page), 'paid');
  await answer(page, false);
  assertOk(await result(page));
  assert.equal(await value(page), 'paid');
});

test('§10.3 the approval of a held request isn\'t reused by the next press', async t => {
  const page = await openAsking(t, MARKED);
  assertOk(await approve(page));
  await begin(page, press('Go'));
  await question(page, 2);
  assert.equal((await settled(page)).length, 1);
  await answer(page, false);
  await result(page);
  assert.deepEqual([await settled(page), marks()[0]], [['POST /x a=1'], 'agent']);
});

test('§9.1 a late request is held under the rules of the call that caused it', async t => {
  const slow = gate();
  const page = await openAsking(t, `<button hx-post="/x">Go</button><button hx-post="/y">Next</button><p hx-get="/late" hx-trigger="more from:body delay:120ms" hx-confirm="Late?"></p>`,
    { routes: { '/x': { headers: { 'HX-Trigger': 'more' } }, '/y': async () => { await slow.opened; return ''; } } });
  assertOk(await act(page, press('Go')));
  await page.evaluate(() => htmx.handrail.use({ confirm: () => true, allow: () => false }));
  const asked = await question(page);
  assert.deepEqual([asked.sentence, asked.control.label], ['Late?', 'Go']);
  await answer(page, true);
  await page.waitForFunction(() => htmx.handrail.snapshot().waitingFor === null);
  await settled(page);
  assert.deepEqual([sent()[1], marks()[1]], ['GET /late', 'agent']);
  slow.open();
});
