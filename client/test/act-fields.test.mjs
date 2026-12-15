import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, sent } from './helpers.mjs';
import { act, answer, assertOk, begin, codeOf, openAsking, question, result, settled } from './acting.mjs';

const EVENTS = `window.seen = [];
  for (const type of ['input', 'change', 'click', 'focusin']) addEventListener(type, e => seen.push(type + ':' + (e.target.id || e.target.localName)), true);`;
const seen = page => page.evaluate(() => window.seen.splice(0));
const set = (page, label, value) => act(page, { do: 'set', label, value });

test('§8.2 text: the value, then input and change, and the focus doesn\'t move (§17)', async t => {
  const page = await open(t, `<label>Name <input id="n"></label><label>Notes <textarea id="t"></textarea></label>
    <label>Day <input id="d" type="date"></label>`, { scripts: { '/events.js': EVENTS } });
  for (const [label, id, value] of [['Name', 'n', 'Atlas'], ['Notes', 't', 'one\r\ntwo'], ['Day', 'd', '2026-12-13']]) {
    assertOk(await set(page, label, value));
    assert.deepEqual(await seen(page), [`input:${id}`, `change:${id}`]);
    assert.equal(await page.inputValue(`#${id}`), value.replace('\r\n', '\n'));
  }
  const again = await set(page, 'Name', 'Atlas');
  assert.equal(again.steps[0].unchanged, true);
  assert.deepEqual(await seen(page), []);
});

test('§8.2 the native setter is used, so a property that the page put on the element doesn\'t matter', async t => {
  const page = await open(t, '<label>Name <input id="n"></label>', {
    scripts: { '/own.js': `addEventListener('DOMContentLoaded', () => {
      Object.defineProperty(document.getElementById('n'), 'value', { get: () => 'fake', set() {}, configurable: true }); });` }
  });
  await set(page, 'Name', 'Atlas');
  assert.equal(await page.evaluate(() => {
    const el = document.getElementById('n');
    delete el.value;
    return el.value;
  }), 'Atlas');
});

test('§8.2 toggles and radio buttons are clicked', async t => {
  const page = await open(t, `<label><input type="checkbox" id="c" hx-post="/c" hx-trigger="click" name="c"> Weekly</label>
    <fieldset><legend>Size</legend><label><input type="radio" name="s" id="s1" value="s" checked> Small</label>
    <label><input type="radio" name="s" id="s2" value="l" hx-post="/s"> Large</label></fieldset>`, { scripts: { '/events.js': EVENTS } });
  assertOk(await set(page, 'Weekly', true), ['POST /c 204']);
  assert.deepEqual(await seen(page), ['click:c', 'input:c', 'change:c']);
  assert.equal((await set(page, 'Weekly', true)).steps[0].unchanged, true);
  assertOk(await set(page, 'Size', 'Large'), ['POST /s 204']);
  assert.deepEqual(await seen(page), ['click:s2', 'input:s2', 'change:s2']);
  assert.equal(await page.isChecked('#s2'), true);
});

test('§8.2 selects: by label, else by value; several; unchanged', async t => {
  const page = await open(t, `<label>Country <select id="s"><option value="fr">France</option><option value="de">Germany</option></select></label>
    <label>Tags <select id="m" multiple><option>bug</option><option>docs</option><option>new</option></select></label>`,
  { scripts: { '/events.js': EVENTS } });
  assertOk(await set(page, 'Country', 'germany'));
  assert.equal(await page.inputValue('#s'), 'de');
  assertOk(await set(page, 'Country', 'fr'));
  assert.equal(await page.inputValue('#s'), 'fr');
  assertOk(await set(page, 'Tags', ['docs', 'new']));
  assert.deepEqual(await page.evaluate(() => [...document.getElementById('m').selectedOptions].map(o => o.value)), ['docs', 'new']);
  assertOk(await set(page, 'Tags', 'bug'));
  assertOk(await set(page, 'Tags', []));
  await seen(page);
  assert.equal((await set(page, 'Country', 'France')).steps[0].unchanged, true);
  assert.deepEqual(await seen(page), []);
});

test('§8.2 what a person couldn\'t do is refused, and nothing is written or dispatched', async t => {
  const page = await open(t, `<label>Fixed <input readonly value="a"></label><label>Short <input maxlength="3"></label>
    <label>Count <input type="number" min="1" max="5"></label><label>Level <input type="range" value="10"></label>
    <label>Day <input type="date" min="2026-01-01" max="2026-12-31"></label><label>File <input type="file"></label>
    <label>Pick <select><option>A</option><option disabled>B</option><option>C</option><option value="x">C</option></select></label>
    <label>Aria <input aria-readonly="true"></label><label>Yes <input type="checkbox"></label>`, { scripts: { '/events.js': EVENTS } });
  const refusals = [['Fixed', 'b', 'disabled'], ['Aria', 'b', 'disabled'], ['Short', 'four', 'invalid'], ['Count', '0', 'invalid'], ['Count', '6', 'invalid'],
    ['Level', '101', 'invalid'], ['Level', '-1', 'invalid'], ['Day', '2027-01-01', 'invalid'], ['Day', '2025-12-31', 'invalid'],
    ['Pick', 'B', 'disabled'], ['Pick', 'Z', 'invalid'], ['Pick', 'C', 'invalid'], ['File', 'a.txt', 'needs-person'],
    ['Count', true, 'bad-call'], ['Yes', 'true', 'bad-call'], ['Pick', ['A'], 'bad-call']];
  for (const [label, value, code] of refusals) {
    assert.equal(codeOf(await set(page, label, value)), `${code}/not-done`, `${label} = ${value}`);
  }
  assert.deepEqual(await seen(page), []);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('input:not([type=file]),select')].map(el => el.value)),
    ['a', '', '', '10', '', 'A', '', 'on']);
  const { error } = await set(page, 'Pick', 'Z');
  assert.deepEqual(error.options.map(({ label }) => label), ['A', 'B', 'C', 'C']);
});

test('§8.2 rejected: a value the browser won\'t take is put back, with no events', async t => {
  const page = await open(t, '<label>Day <input id="d" type="date" value="2026-05-01"></label><label>Count <input id="c" type="number" value="2"></label>',
    { scripts: { '/events.js': EVENTS } });
  assert.equal(codeOf(await set(page, 'Day', 'tomorrow')), 'rejected/not-done');
  assert.equal(codeOf(await set(page, 'Count', 'many')), 'rejected/not-done');
  assert.deepEqual([await page.inputValue('#d'), await page.inputValue('#c')], ['2026-05-01', '2']);
  assert.deepEqual(await seen(page), []);
});

test('§8.2 a page that reformats the value isn\'t a failure, and values show what is there', async t => {
  const page = await open(t, '<form aria-label="F"><label>Code <input id="c"></label><label>Other <input value="o"></label></form>', {
    scripts: { '/format.js': 'addEventListener("input", e => { e.target.value = e.target.value.toUpperCase(); });' }
  });
  const result = await set(page, 'Code', 'abc');
  assertOk(result);
  assert.deepEqual(result.values.map(({ label, value }) => [label, value]), [['Code', 'ABC'], ['Other', 'o']]);
});

test('§8.2 a page that undoes the click on a checkbox: refused', async t => {
  const page = await open(t, '<label><input type="checkbox"> Agree</label>', {
    scripts: { '/undo.js': 'addEventListener("click", e => { if (e.target.type === "checkbox") e.preventDefault(); });' }
  });
  assert.equal(codeOf(await set(page, 'Agree', true)), 'refused/not-done');
});

test('§8.2, §10.2 a secret: always dispatched, never "unchanged", and its options aren\'t listed; a toggle is left to a person', async t => {
  const page = await open(t, `<label>Pass <input type="password" id="p" value="hunter2"></label>
    <label hx-handrail:secret>Flag <input type="checkbox" id="f" checked></label>
    <div hx-handrail:secret><label>Plan <select id="s" aria-label="Plan"><option>gold</option><option>silver</option></select></label></div>`,
  { scripts: { '/events.js': EVENTS } });
  const find = kind => page.evaluate(k => htmx.handrail.snapshot().controls.find(c => c.kind === k).ref, kind);
  let result = await act(page, { do: 'set', ref: await find('text'), value: 'hunter2' });
  assertOk(result);
  assert.deepEqual([result.steps[0].unchanged, await seen(page)], [undefined, ['input:p', 'change:p']]);
  assert.ok(!JSON.stringify(result).includes('hunter2'));
  result = await act(page, { do: 'set', ref: await find('toggle'), value: true });
  assert.deepEqual([result.error.code, await seen(page)], ['needs-person', []]);
  result = await act(page, { do: 'set', ref: await find('choice'), value: 'bronze' });
  assert.equal(result.error.code, 'needs-person');
  assert.ok(!/gold|silver/.test(JSON.stringify(result)));
});

test('§9.4 invalid: the browser stops the submit, for htmx and native forms, and the fields are named', async t => {
  for (const attributes of ['hx-post="/x"', 'method="post" action="/x"', 'hx-post="/x" hx-trigger="submit delay:50ms"']) {
    const page = await open(t, `<form aria-label="F" ${attributes}><label>Email <input type="email" name="e" value="nope"></label>
      <label>Ok <input value="fine"></label><button>Send</button></form>`);
    for (const step of [{ do: 'press', label: 'Send' }, { do: 'submit', label: 'F' }]) {
      const { error } = await act(page, step);
      assert.equal(`${error.code}/${error.outcome}`, 'invalid/not-done');
      assert.deepEqual(error.fields.map(({ label }) => label), ['Email']);
      assert.ok(error.fields[0].problem.length > 0);
    }
    assert.deepEqual(await settled(page), [], attributes);
  }
});

test('§9.4 invalid: also when htmx checks the form only after a delay', async t => {
  const page = await open(t, '<form><input name="e" aria-label="E" required><button type="button" hx-post="/x" hx-validate="true" hx-trigger="click delay:60ms">Go</button></form>');
  const { error } = await act(page, { do: 'press', label: 'Go' });
  assert.deepEqual([error?.code, error?.fields.map(({ label }) => label)], ['invalid', ['E']]);
});

test('§9.4 a page script that calls checkValidity() doesn\'t make a set invalid', async t => {
  const page = await open(t, '<label>Email <input type="email"></label>', {
    scripts: { '/check.js': 'addEventListener("input", e => e.target.checkValidity());' }
  });
  assertOk(await set(page, 'Email', 'half'));
  assert.deepEqual(sent(), []);
});

test('§8.2 a declined radio set gives back the choice there was, also one that an agent can\'t see', async t => {
  const radio = (value, more) => `<label><input type="radio" name="plan" value="${value}" ${more}>${value}</label>`;
  for (const hide of ['hx-handrail:hidden', 'hidden']) {
    const page = await openAsking(t, `<form><fieldset><legend>Plan</legend><div ${hide}>${radio('ent', 'checked')}</div>${radio('free', 'hx-post="/plan" hx-swap="none" hx-handrail:confirm="Changes it."')}</fieldset><input type="radio" aria-label="Nameless" checked><fieldset><legend>Extra</legend><input type="radio" aria-label="Other" hx-post="/plan" hx-swap="none" hx-handrail:confirm></fieldset></form>
      <form>${radio('ent', '')}</form><input type="radio" name="plan" aria-label="Alone" checked>`);
    const chosen = () => page.evaluate(() => [...document.querySelectorAll('input')].map(one => one.checked));
    await begin(page, { do: 'set', label: 'Extra', value: 'Other' });
    await question(page);
    await answer(page, true);
    await result(page);
    const before = await chosen();
    assert.deepEqual(before, [true, false, true, true, false, true], 'radio buttons without a name aren\'t a group');
    for (const yes of [false, true]) {
      await page.keyboard.press('Shift');
      await begin(page, { do: 'set', label: 'Plan', value: 'free' });
      await question(page, yes ? 3 : 2);
      assert.deepEqual(await chosen(), before, hide);
      await answer(page, yes);
      await result(page);
      assert.deepEqual(await chosen(), yes ? [false, true, true, true, false, true] : before, hide);
    }
  }
});
