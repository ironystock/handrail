import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, marks, open, sent, without } from './helpers.mjs';
import { act, assertOk, codeOf, openAsking, settled } from './acting.mjs';

/** Runs one step and gives its code. */
const code = async (page, step) => codeOf(await act(page, step));

test('§8.1 press clicks: an htmx button, a plain one and an ARIA one', async t => {
  const page = await open(t, `<button id="a" hx-post="/a">Load</button><button id="b" type="button">Plain</button>
    <div id="c" role="tab">Tab</div><div hx-get="/d" hx-trigger="click">Box</div>`, {
    scripts: { '/clicks.js': 'window.clicks = []; addEventListener("click", e => clicks.push(e.target.id + e.isTrusted));' }
  });
  for (const label of ['Load', 'Plain', 'Tab', 'Box']) assertOk(await act(page, { do: 'press', label }));
  assert.deepEqual(await page.evaluate(() => window.clicks), ['afalse', 'bfalse', 'cfalse', 'false']);
  assert.deepEqual(sent(), ['POST /a', 'GET /d']);
});

test('§8 a disabled control is refused for every verb, and nothing is dispatched', async t => {
  const page = await open(t, `<button disabled>Off</button><button aria-disabled="true" hx-post="/x">Aria</button>
    <label>Name <input disabled></label><form aria-label="Pay" action="/pay"><button disabled>Send</button></form>
    <fieldset disabled><button>In set</button></fieldset><div inert><button>Inert</button></div>
    <a href="/y" aria-disabled="true">Go</a>`);
  assert.equal(await code(page, { do: 'press', label: 'Off' }), 'disabled/not-done');
  assert.equal(await code(page, { do: 'press', label: 'Aria' }), 'disabled/not-done');
  assert.equal(await code(page, { do: 'press', label: 'In set' }), 'disabled/not-done');
  assert.equal(await code(page, { do: 'set', label: 'Name', value: 'x' }), 'disabled/not-done');
  assert.equal(await code(page, { do: 'submit', label: 'Pay' }), 'disabled/not-done');
  assert.equal(await code(page, { do: 'follow', label: 'Go' }), 'disabled/not-done');
  assert.equal(await code(page, { do: 'press', label: 'Inert' }), 'unreachable/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§8.3 open and close: details, with a trigger on the summary or on the element', async t => {
  const page = await open(t, `<details><summary hx-get="/s">More</summary>Text</details>
    <details hx-get="/d" hx-trigger="toggle"><summary>Other</summary>Text</details>`);
  let result = await act(page, { do: 'open', label: 'More' });
  assertOk(result, ['GET /s 200'].map(line => line.replace('200', '204')));
  assert.equal((await act(page, { do: 'open', label: 'More' })).steps[0].unchanged, true);
  assertOk(await act(page, { do: 'close', label: 'More' }));
  result = await act(page, { do: 'open', label: 'Other' });
  assert.equal(result.steps[0].requests[0].path, '/d', 'toggle comes in a later task, and is still waited for (§9.1)');
  assert.deepEqual([...new Set(marks())], ['agent']);
});

test('§8.3 a details or dialog that the page keeps as it is: refused', async t => {
  const page = await open(t, '<details><summary>More</summary>Text</details><dialog aria-label="Edit">Hello</dialog>', {
    scripts: { '/keep.js': `addEventListener('click', e => { if (e.target.matches('summary')) e.preventDefault(); });
      addEventListener('cancel', e => e.preventDefault(), true);
      addEventListener('DOMContentLoaded', () => document.querySelector('dialog').show());` }
  });
  assert.equal(await code(page, { do: 'open', label: 'More' }), 'refused/not-done');
  assert.equal(await code(page, { do: 'close', label: 'Edit' }), 'refused/not-done');
  assert.equal(await page.evaluate(() => document.querySelector('dialog').open), true);
});

test('§8.3 close on a dialog: it closes, and a request on its close event is waited for', async t => {
  const page = await open(t, '<dialog aria-label="Edit" hx-post="/closed" hx-trigger="close">Hello</dialog>', {
    scripts: { '/show.js': 'addEventListener("DOMContentLoaded", () => document.querySelector("dialog").showModal());' }
  });
  const result = await act(page, { do: 'close', label: 'Edit' });
  assertOk(result, ['POST /closed 204']);
  assert.equal(await code(page, { do: 'close', label: 'Edit' }), 'not-found/not-done', 'a closed dialog isn\'t listed');
});

test('§8.4 follow refuses new tabs, downloads and other schemes, and follows the rest', async t => {
  const page = await open(t, `<a href="/a" target="_blank">Tab</a><a href="/b" download>File</a>
    <a href="mailto:a@b.example">Mail</a><a href="javascript:window.ran = true">Code</a>
    <a href="/c" hx-get="/c">Good</a><a href="#part">Part</a>`);
  for (const label of ['Tab', 'File', 'Mail', 'Code']) {
    assert.equal(await code(page, { do: 'follow', label }), 'needs-person/not-done', label);
  }
  assertOk(await act(page, { do: 'follow', label: 'Good' }), ['GET /c 204']);
  const result = await act(page, { do: 'follow', label: 'Part' });
  assertOk(result);
  assert.equal(result.navigating, undefined, '§9.6 a fragment is not navigation');
  assert.equal(await page.evaluate(() => location.hash + window.ran), '#partundefined');
  assert.deepEqual(await settled(page), ['GET /c']);
});

test('§8.4 a <base target> opens new tabs too', async t => {
  const page = await open(t, '<a href="/a">Go</a>', { head: '<base target="_blank">' });
  assert.equal(await code(page, { do: 'follow', label: 'Go' }), 'needs-person/not-done');
});

test('§8.5 submit: by form or default button, with the button\'s value, and without any button', async t => {
  const page = await open(t, `<form aria-label="One" hx-post="/one"><input name="a" value="1"><button name="go" value="first">Send</button>
    <button name="go" value="second">Other</button></form><form aria-label="Two" hx-post="/two"><input name="requestSubmit" value="2"></form>`);
  assertOk(await act(page, { do: 'submit', label: 'One' }));
  assertOk(await act(page, { do: 'submit', label: 'Send' }));
  assertOk(await act(page, { do: 'submit', label: 'Two' }));
  assert.equal(await code(page, { do: 'submit', label: 'Other' }), 'unsupported/not-done');
  assert.deepEqual(sent(), ['POST /one a=1&go=first', 'POST /one a=1&go=first', 'POST /two requestSubmit=2']);
});

test('§8.5, §10.1 a form whose default button is hidden can\'t be submitted', async t => {
  const page = await open(t, '<form aria-label="Pay" hx-post="/pay"><button hx-handrail:hidden>Secretly</button></form>');
  const result = await act(page, { do: 'submit', label: 'Pay' });
  assert.equal(codeOf(result), 'unsupported/not-done');
  assert.ok(!JSON.stringify(result).includes('Secretly'));
  assert.deepEqual(await settled(page), []);
});

test('§8.5 the default button of a form that isn\'t listed finds it', async t => {
  const page = await open(t, '<form style="display: contents" hx-post="/x"><button>Send</button></form>');
  assertOk(await act(page, { do: 'submit', label: 'Send' }), ['POST /x 204']);
});

test('§8.6 handrail adds no validation: a button with its own hx-post sends an invalid form', async t => {
  const page = await open(t, '<form><input name="a" required><button type="button" hx-post="/x">Save draft</button></form>');
  assertOk(await act(page, { do: 'press', label: 'Save draft' }), ['POST /x 204']);
  assert.deepEqual(sent(), ['POST /x a=']);
});

const EXPECT = `<label>Name <input value="Atlas"></label><label>Empty <input></label><label>On <input type="checkbox" checked></label>
  <label>Pick <select><option value="fr">France</option><option value="de">Germany</option></select></label>
  <label>Many <select multiple><option selected>A</option><option selected>B</option><option>C</option></select></label>
  <details><summary>More</summary>x</details><button disabled>Off</button><button>Twice</button><button>Twice</button>
  <label>Code <input type="password" value="hunter2"></label>`;

test('§8.7 expect: what holds', async t => {
  const page = await open(t, EXPECT);
  const held = [{ label: 'Name' }, { label: 'Name', value: 'Atlas' }, { label: 'Name', state: 'filled' }, { label: 'Empty', state: 'empty' },
    { label: 'On', value: true }, { label: 'Pick', value: 'France' }, { label: 'Pick', value: 'fr' }, { label: 'Many', value: ['B', 'A'] },
    { label: 'More', state: 'closed' }, { label: 'Off', state: 'disabled' }, { label: 'Name', state: 'enabled', value: 'Atlas' },
    { label: 'Nothing like it', state: 'absent' }, { label: 'Code', state: 'filled' }, { label: 'Code', state: 'enabled' }];
  const result = await act(page, ...held.map(step => ({ do: 'expect', ...step })));
  assertOk(result, []);
  assert.equal(result.steps.length, held.length);
});

test('§8.7 expect: what doesn\'t, with the control as it is now', async t => {
  const page = await open(t, EXPECT);
  const codes = [[{ label: 'Name', value: 'atlas' }, 'expect-failed'], [{ label: 'Name', state: 'empty' }, 'expect-failed'],
    [{ label: 'On', value: false }, 'expect-failed'], [{ label: 'On', value: 'true' }, 'bad-call'],
    [{ label: 'Many', value: ['A'] }, 'expect-failed'], [{ label: 'Many', value: ['A', 'B', 'C'] }, 'expect-failed'],
    [{ label: 'More', state: 'open' }, 'expect-failed'], [{ label: 'Off', state: 'enabled' }, 'expect-failed'],
    [{ label: 'Name', state: 'absent' }, 'expect-failed'], [{ label: 'Twice', state: 'absent' }, 'expect-failed'],
    [{ label: 'Gone' }, 'not-found'], [{ label: 'Twice' }, 'ambiguous'], [{ label: 'Off', value: 'x' }, 'unsupported'],
    [{ label: 'Off', state: 'filled' }, 'unsupported'], [{ label: 'h1-abcd', state: 'absent' }, 'not-found']];
  for (const [step, expected] of codes) {
    const { error } = await act(page, { do: 'expect', ...step });
    assert.equal(error?.code, expected, JSON.stringify(step));
    if (expected === 'expect-failed' && step.label !== 'Twice') assert.equal(error.control.label, step.label);
  }
});

test('§8.7, §10.2 expect on a secret tells nothing about its value', async t => {
  const page = await open(t, EXPECT);
  for (const step of [{ value: 'hunter2' }, { value: 'wrong' }, { value: 'hunter2', state: 'filled' }, { state: 'open' }]) {
    const { error } = await act(page, { do: 'expect', label: 'Code', ...step });
    assert.equal(error.code, 'unsupported');
    assert.ok(!JSON.stringify(error).includes('hunter2'));
  }
});

test('§8.7 expect asks nobody and fires no before:step', async t => {
  const page = await openAsking(t, '<button hx-handrail:confirm="Really?">Go</button>', {
    scripts: { '/rule.js': 'window.calls = 0; htmx.handrail.use({ allow: () => { calls += 1; return false; } });'
      + 'document.addEventListener("htmx:handrail:before:step", () => { calls += 1; });' }
  });
  assertOk(await act(page, { do: 'expect', label: 'Go' }));
  assert.equal(await page.evaluate(() => window.calls), 0);
});

test('§6.1 a step by ref acts on that control, and a ref to a changed one does nothing', async t => {
  const page = await open(t, '<button id="b" hx-post="/a">Go</button>');
  const { ref } = await control(page, 'Go');
  assertOk(await act(page, { do: 'press', ref }), ['POST /a 204']);
  await page.evaluate(() => { document.getElementById('b').textContent = 'Delete everything'; });
  const { error } = await act(page, { do: 'press', ref });
  assert.deepEqual([error.code, error.control.label], ['changed', 'Delete everything']);
  assert.deepEqual(await settled(page), ['POST /a']);
  assert.deepEqual(without(error, 'message', 'control'), { step: 1, code: 'changed', outcome: 'not-done' });
});
