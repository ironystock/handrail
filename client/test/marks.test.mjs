import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, controls, labels, open, query, resolve, snapshot, swap } from './helpers.mjs';

const SUFFIXES = ['', ':inherited', ':append', ':inherited:append'];

test('§4.3 every spelling of a mark, on the control and on an ancestor, whatever its value', async t => {
  const names = ['hx-handrail:hidden', 'data-hx-handrail:hidden'].flatMap(name => SUFFIXES.map(end => name + end));
  const page = await open(t, names.map(name => `<button ${name}>no</button><div ${name}="false"><p><button>no</button></p></div>`)
    .join('') + '<button hx-handrail:hiddenish>yes</button>');
  assert.deepEqual(await labels(page), ['yes']);
});

test('§4.3 a metaCharacter and another prefix', async t => {
  const page = await open(t, `<button hx-handrail-hidden>no</button><button x-hx-handrail-hidden>no</button>
    <div hx-handrail-hidden-inherited><button>no</button></div><button hx-handrail:hidden>no, the colon still counts</button>
    <button x-hx-get="/x" hx-handrail-confirm="Sure?">yes</button>`,
  { config: '{"metaCharacter": "-", "prefix": "x-hx-"}' });
  const found = await controls(page);
  assert.deepEqual(found.map(c => [c.label, c.confirm, c.request]), [['yes', 'Sure?', 'GET /x']]);
});

test('§4.3 all three marks in the data-hx- spelling', async t => {
  const page = await open(t, `<button data-hx-handrail:confirm="Sure?">a</button><button data-hx-handrail:hidden>b</button>
    <input aria-label="c" value="hunter2" data-hx-handrail:secret>`);
  const [a, c] = await controls(page);
  assert.equal(a.confirm, 'Sure?');
  assert.deepEqual([c.label, c.value, c.secret], ['c', '[secret]', true]);
});

test('§4.3 marks apply to descendants without :inherited or implicitInheritance', async t => {
  const page = await open(t, '<div hx-handrail:secret><div><input value="hunter2"></div></div>');
  assert.equal((await controls(page))[0].value, '[secret]');
});

test('§4.3 a mark that a swap adds counts at the next look', async t => {
  const page = await open(t, '<div id="t"><button id="b">Delete</button></div>', {
    routes: { '/marked': '<button id="b" hx-handrail:hidden>Delete</button>' }
  });
  assert.deepEqual(await labels(page), ['Delete']);
  await swap(page, '/marked', '#t', 'innerMorph');
  assert.deepEqual(await labels(page), []);
});

test('§4.3 data-agent-* attributes are not read', async t => {
  const page = await open(t, '<button data-agent-hidden>a</button>');
  assert.deepEqual(await labels(page), ['a']);
});

test('§10.1 hidden covers a control whose form owner is hidden', async t => {
  const page = await open(t, `<form id="f" hx-handrail:hidden></form><button form="f">no</button>
    <div hx-handrail:hidden><form id="g"></form></div><input form="g" aria-label="no"><button>yes</button>`);
  assert.deepEqual(await labels(page), ['yes']);
});

// Two pages that differ only in whether the hidden parts exist must answer everything alike.
const REST = `<button>Delete draft</button><details><summary>More</summary></details>
  <table><tr><td>Sam</td><td><button>Edit</button></td></tr></table><p role="status">Ready</p>`;
const HIDDEN = `<button hx-handrail:hidden>Delete account</button>
  <div hx-handrail:hidden><h2>Classified</h2><p role="status">Classified</p><input aria-label="Classified code" value="Classified">
  <details><summary>Classified</summary></details></div>`;
for (const step of [{ do: 'press', label: 'Delete account' }, { do: 'set', label: 'classified' },
  { do: 'open', label: 'Classified' }, { do: 'expect', label: 'Delete account', state: 'present' },
  { do: 'follow', label: 'Delete account' }]) {
  test(`§10.1 naming a hidden control is like naming none: ${step.do} ${step.label}`, async t => {
    const answers = [];
    for (const body of [HIDDEN + REST, REST]) {
      const page = await open(t, body, { exposed: true });
      const result = [await resolve(page, step), await snapshot(page), await query(page, { text: step.label })];
      const text = JSON.stringify(result);
      const nonce = text.match(/"h\d+-([a-z0-9]{4})"/)[1];
      answers.push(text.replaceAll(`-${nonce}"`, '-nnnn"').replace(/127\.0\.0\.1:\d+/g, 'host'));
    }
    assert.equal(answers[0], answers[1]);
    assert.ok(answers[0].includes('not-found'));
    assert.equal(/classified/i.test(answers[0].replaceAll(step.label, '')), false);
  });
}

test('§10.1 an ambiguous name counts only the controls that are not hidden', async t => {
  const page = await open(t, '<button id="a">Go</button><button hx-handrail:hidden>Go</button>', { exposed: true });
  assert.equal((await resolve(page, { do: 'press', label: 'Go' })).control.id, 'a');
});

test('§10.1 hidden text stays out of sentences the client writes', async t => {
  const page = await open(t, `<table><tr><th scope="row">Sam <i hx-handrail:hidden>Classified</i></th>
    <td><button hx-handrail:confirm>Remove</button></td></tr></table>`);
  assert.equal((await control(page, 'Remove')).confirm, 'Press "Remove" for "Sam"?');
});

test('§4.2, §5 the minified htmx gives the same snapshot', async t => {
  const body = `<form hx-post="/save" aria-label="F"><input aria-label="a" type="password" value="x"><button>Save</button></form>
    <div hx-get="/x" hx-trigger="click from:body">b</div><div hx-get="/x" hx-trigger="load delay:900s">c</div>`;
  const seen = [];
  for (const htmx of [true, 'min']) {
    const page = await open(t, body, { htmx });
    seen.push((await controls(page)).map(({ ref, ...rest }) => rest));
  }
  assert.deepEqual(seen[0], seen[1]);
  assert.equal(seen[0].length, 4);
});
