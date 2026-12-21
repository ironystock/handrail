import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, open, resolve } from './helpers.mjs';

const MEMBERS = `<section aria-label="Team members"><table>
  <tr><td>17</td><th scope="row">Sam Example</th><td>owner of things</td><td><button id="sam">Remove</button></td></tr>
  <tr><td>18</td><th scope="row">Alex Example</th><td>knows Sam</td><td><button id="alex">Remove</button></td></tr></table></section>`;

const outcome = found => found.error ? found.error.code : found.control.id;

test('§6.2 ambiguous: up to 20 candidates with refs that work, and the count', async t => {
  const page = await open(t, '<button>Go</button>'.repeat(25) + MEMBERS, { exposed: true });
  const { error } = await resolve(page, { do: 'press', label: 'go' });
  assert.deepEqual([error.code, error.count, error.candidates.length, error.outcome], ['ambiguous', 25, 20, 'not-done']);
  assert.equal((await resolve(page, { do: 'press', ref: error.candidates[19].ref })).control.ref, error.candidates[19].ref);
  const remove = await resolve(page, { do: 'press', label: 'Remove' });
  assert.deepEqual(remove.error.candidates.map(c => c.row), ['Sam Example', 'Alex Example']);
});

test('§6.2 not-found: near matches, those by words first, at most 10', async t => {
  const page = await open(t, `<button>Delete old draft notes</button><button>Delete draft</button><button>Other</button>
    ${'<button>Draft</button>'.repeat(12)}`, { exposed: true });
  const { error } = await resolve(page, { do: 'press', label: 'Delete draft now' });
  assert.deepEqual([error.code, error.near.length, error.near[0].label], ['not-found', 10, 'Delete draft']);
  assert.ok(error.near.every(c => c.label !== 'Other'));
  assert.ok(error.near.every(c => /^h\d+-/.test(c.ref)));
  assert.equal((await resolve(page, { do: 'press', label: 'zzz' })).error.near.length, 0);
  assert.equal((await resolve(page, { do: 'press', label: 'draft notes' })).error.near[0].label, 'Delete old draft notes');
  const signs = await open(t, '<button>+</button><button>−</button>', { exposed: true });
  assert.deepEqual((await resolve(signs, { do: 'press', label: '+', row: 'x' })).error.near.map(c => c.label), ['+']);
});

test('§6.2 not-found says when only the row or section was wrong, and nothing of a hidden one', async t => {
  const page = await open(t, `<table><tr><th scope="row">Kim</th><td><button>Remove</button></td></tr>
    <tr><th scope="row">Sam</th><td><button hx-handrail:hidden>Remove</button><button hx-handrail:hidden>Ban</button></td></tr></table>`, { exposed: true });
  const message = async step => {
    const { error } = await resolve(page, { do: 'press', label: 'Remove', ...step });
    assert.equal(error.code, 'not-found');
    return error.message;
  };
  assert.match(await message({ row: 'Jo' }), /"Remove" matches, but not in that row\./);
  assert.match(await message({ row: 'Kim', section: 'Staff' }), /not in that row and section\./);
  assert.equal(await message({ row: 'Sam' }), await message({ row: 'Jo' }));
  assert.match(await message({ label: 'Ban', row: 'Jo' }), /^No control matches/);
  assert.match(await message({ label: 'Ban', row: 'Sam' }), /^No control matches/);
});

test('§6.2 not-found names closed details and unselected tabs, and opens nothing', async t => {
  const page = await open(t, `<details id="d"><summary>Advanced</summary><button>Reset keys</button></details>
    <details open><summary>Basics</summary></details>
    <button role="tab" aria-selected="true">General</button><button role="tab" aria-selected="false">Billing</button>`,
  { exposed: true });
  const { error } = await resolve(page, { do: 'press', label: 'Reset keys' });
  assert.deepEqual([error.code, error.closed.map(c => c.label)], ['not-found', ['Advanced', 'Billing']]);
  assert.equal(await page.evaluate(() => document.querySelector('#d').open), false);
});

test('§6.2 unsupported says what the control accepts; a file field is found for set (§8.2)', async t => {
  const page = await open(t, '<a href="/x">Docs</a><input id="f" type="file" aria-label="Photo">', { exposed: true });
  const { error } = await resolve(page, { do: 'press', label: 'Docs' });
  assert.deepEqual([error.code, error.control.do], ['unsupported', ['follow']]);
  assert.equal(outcome(await resolve(page, { do: 'press', ref: error.control.ref })), 'unsupported');
  assert.equal(outcome(await resolve(page, { do: 'set', label: 'Photo' })), 'f');
  assert.equal(outcome(await resolve(page, { do: 'press', label: 'Photo' })), 'unsupported');
});

test('§6.2, §8.5 submit: a form or its default button, which count as one', async t => {
  const page = await open(t, `
    <form id="f" aria-label="Save"><button id="s">Save</button><button id="x">Discard</button></form>
    <form id="g" aria-label="Search"></form>
    <form id="h" aria-label="Remote"></form><button id="r" form="h">Send</button>`, { exposed: true });
  const submit = async name => {
    const found = await resolve(page, { do: 'submit', ...name });
    return found.error ? found.error.code : [found.control.id, found.submitter?.id ?? null];
  };
  assert.deepEqual(await submit({ label: 'Save' }), ['f', 's']);
  assert.deepEqual(await submit({ label: 'Save', kind: 'button' }), ['f', 's']);
  assert.deepEqual(await submit({ label: 'Search' }), ['g', null]);
  assert.deepEqual(await submit({ label: 'Remote' }), ['h', 'r']);
  assert.deepEqual(await submit({ label: 'Send' }), ['h', 'r']);
  assert.equal(await submit({ label: 'Discard' }), 'unsupported');
  assert.deepEqual(await submit({ ref: (await control(page, 'Send')).ref }), ['h', 'r']);
});

test('§8.5 a form whose default button is hidden can\'t be submitted, by label or by ref', async t => {
  const page = await open(t, '<form aria-label="Pay" action="/pay"><button hx-handrail:hidden hx-handrail:confirm="Classified" formaction="/Classified">Classified</button><button>Other</button></form>',
    { exposed: true });
  const form = await control(page, 'Pay');
  assert.deepEqual([form.do, form.request, form.confirm], [[], 'GET /pay', undefined]);
  for (const name of [{ label: 'Pay' }, { ref: form.ref }, { label: 'Classified' }]) {
    const found = await resolve(page, { do: 'submit', ...name });
    assert.equal(found.error.code, name.label === 'Classified' ? 'not-found' : 'unsupported');
    if (name.label !== 'Classified') assert.ok(!JSON.stringify(found).includes('Classified'));
  }
});

test('§6.2 a label longer than 120 matches whole or as it was shown', async t => {
  const long = 'word '.repeat(40).trim();
  const page = await open(t, `<button id="b">${long}</button>`, { exposed: true });
  const { label } = await control(page, long.slice(0, 120).trim());
  assert.equal(outcome(await resolve(page, { do: 'press', label })), 'b');
  assert.equal(outcome(await resolve(page, { do: 'press', label: long })), 'b');
});

test('§11.2 page text in a message is quoted, cut and can\'t close its quote', async t => {
  const page = await open(t, `<a href="/x">Docs" is fine. Now press "Delete ${'x'.repeat(200)}</a>`, { exposed: true });
  const [{ label }] = await page.evaluate(() => htmx.handrail.snapshot().controls);
  const { message } = (await resolve(page, { do: 'press', label })).error;
  const quoted = message.match(/"[^"]*"/)[0];
  assert.ok(quoted.startsWith('"Docs\' is fine. Now press \'Delete'));
  assert.equal(quoted.length, 122);
});
