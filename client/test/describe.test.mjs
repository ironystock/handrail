import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, controls, open, without } from './helpers.mjs';

test('§5.6 the example in the spec', async t => {
  const page = await open(t, `<section aria-labelledby="h"><h2 id="h">Members</h2><table>
    <tr id="member-2"><th scope="row">Sam Example</th><td><button hx-delete="/projects/example/members/2"
      hx-handrail:confirm="Removes Sam Example from the project.">Remove</button></td></tr></table></section>`);
  const [found] = await controls(page);
  assert.deepEqual(without(found, 'ref'), { kind: 'button', label: 'Remove', row: 'Sam Example', section: 'Members',
    do: ['press'], request: 'DELETE /projects/example/members/2', confirm: 'Removes Sam Example from the project.' });
});

test('§5.6 type and value of every field', async t => {
  const page = await open(t, `
    <input aria-label="text" value="a"><input aria-label="empty"><input type="date" aria-label="date" value="2026-12-13">
    <textarea aria-label="area">one\ntwo</textarea><input type="file" aria-label="file">
    <input type="checkbox" aria-label="on" checked><input type="checkbox" aria-label="off">
    <select aria-label="one"><option value="v1">First</option><option value="v2" selected>Second</option></select>
    <select aria-label="many" multiple><option selected>a</option><option>b</option><option selected>c</option></select>
    <select aria-label="none" multiple><option>a</option></select>
    <fieldset><legend>set</legend><input type="radio" name="r" value="1"><input type="radio" name="r" value="2" checked></fieldset>
    <fieldset><legend>unset</legend><input type="radio" name="q" value="1"></fieldset>
    <button value="x">button</button>`);
  const seen = Object.fromEntries((await controls(page)).map(c => [c.label, [c.type, c.value]]));
  assert.deepEqual(seen, { text: ['text', 'a'], empty: ['text', ''], date: ['date', '2026-12-13'],
    area: ['textarea', 'one\ntwo'], file: [undefined, ''], on: [undefined, true], off: [undefined, false],
    one: [undefined, 'v2'], many: [undefined, ['a', 'c']], none: [undefined, []], set: [undefined, '2'],
    unset: [undefined, undefined], button: [undefined, undefined] });
});

test('§5.6 a field without a label is described with its name', async t => {
  const page = await open(t, '<input name="q"><input name="r" aria-label="R"><input><button name="b"></button>');
  assert.deepEqual((await controls(page)).map(c => c.name), ['q', undefined, undefined, undefined]);
});

test('§5.6 options: up to 20, then a count; disabled ones are marked; hidden ones are left out', async t => {
  const page = await open(t, `
    <select aria-label="few"><option value="">Choose</option><option disabled>b</option>
      <optgroup label="G" disabled><option>c</option></optgroup><option hidden>d</option>
      <option hx-handrail:hidden selected>e</option></select>
    <select aria-label="many">${'<option>x</option>'.repeat(21)}</select>
    <fieldset><legend>radios</legend><label><input type="radio" name="r" value="1">One</label>
      <label><input type="radio" name="r" value="2" disabled>Two</label>
      <label hx-handrail:hidden><input type="radio" name="r" value="3" checked>Three</label></fieldset>`);
  const few = await control(page, 'few');
  assert.deepEqual(few.options, [{ label: 'Choose', value: '' }, { label: 'b', value: 'b', disabled: true },
    { label: 'c', value: 'c', disabled: true }]);
  assert.equal('value' in few, false, 'the chosen option is hidden');
  assert.equal('optionCount' in few, false);
  const many = await control(page, 'many');
  assert.deepEqual([many.options.length, many.optionCount], [20, 21]);
  const radios = await control(page, 'radios');
  assert.deepEqual(radios.options, [{ label: 'One', value: '1' }, { label: 'Two', value: '2', disabled: true }]);
  assert.equal('value' in radios, false);
});

test('§5.6 open, required and readonly', async t => {
  const page = await open(t, `<details open><summary>a</summary></details><details><summary>b</summary></details>
    <input aria-label="c" required value="1"><input aria-label="d" readonly><input aria-label="e" aria-required="true">
    <input type="checkbox" aria-label="f" readonly>`);
  const seen = (await controls(page)).map(c => [c.label, c.open, c.required, c.readonly]);
  assert.deepEqual(seen, [['a', true, undefined, undefined], ['b', false, undefined, undefined],
    ['c', undefined, true, undefined], ['d', undefined, undefined, true], ['e', undefined, true, undefined],
    ['f', undefined, undefined, undefined]]);
});

test('§5.6 invalid, and problem from errormessage, describedby or the browser', async t => {
  const page = await open(t, `
    <input aria-label="a" required aria-errormessage="m1" aria-describedby="m2"><p id="m1">From errormessage</p>
    <input aria-label="b" required aria-errormessage="none" aria-describedby="m2"><p id="m2">From describedby</p>
    <input aria-label="c" required aria-describedby="m3"><p id="m3" hidden>Not showing</p>
    <input aria-label="d" aria-invalid="true" value="ok"><input aria-label="e" value="fine" aria-describedby="m2">
    <input aria-label="f" required disabled>
    <input aria-label="g" aria-invalid="true" aria-describedby="m4"><p id="m4">${'p'.repeat(300)}</p>
    <input aria-label="h" required aria-describedby="m5"><p id="m5">Bad <b hx-handrail:hidden>HIDDEN</b></p>
    <input aria-label="i" type="number" value="9" max="5">`);
  const seen = Object.fromEntries((await controls(page)).map(c => [c.label, [c.invalid, c.problem]]));
  const browserSays = await page.evaluate(() => document.querySelector('[aria-label=c]').validationMessage);
  assert.ok(browserSays);
  assert.deepEqual(without(seen, 'i'), { a: [true, 'From errormessage'], b: [true, 'From describedby'],
    c: [true, browserSays], d: [true, undefined], e: [undefined, undefined], f: [undefined, undefined],
    g: [true, 'p'.repeat(200)], h: [true, 'Bad'] });
  assert.equal(seen.i[0], true);
});

test('§5.6 request: method and path, no query string, another origin first', async t => {
  const page = await open(t, `
    <a href="/a?token=1#x">native</a><a href="https://u:p@other.example/b?c=1">foreign</a>
    <a href="#part">fragment</a><a href="/page?x=1">other query</a><a href="mailto:a@b.example">mail</a>
    <a href="javascript:void 0">script</a><a href="/native" hx-get="/via-htmx?q=1">htmx link</a>
    <a href="/native" hx-get="/no" hx-trigger="mouseenter">hover link</a>
    <div hx-boost:inherited="true"><a href="/boosted">boosted</a></div>
    <button type="button">inert</button><button hx-post="js:go()">js</button>
    <form method="post" action="/form?t=1" aria-label="native form"><button>one</button>
      <button formaction="/two" formmethod="get">two</button><button type="reset">reset</button>
      <button hx-put="/own">own</button></form>
    <form hx-patch="/hx-form" action="/native" aria-label="htmx form"><button formaction="/ignored">three</button></form>
    <form hx-post="/auto" hx-trigger="change" action="/plain" aria-label="change form"><button>four</button></form>
    <dialog open aria-label="dlg"><form method="dialog" aria-label="dialog form"><button>five</button></form></dialog>
    <input aria-label="search" hx-get="/search?x=1" hx-trigger="keyup"><input aria-label="plain field">
    <input aria-label="poller" hx-get="/poll" hx-trigger="every 900s">
    <select aria-label="auto select" hx-post="/pick"><option>1</option></select>
    <details hx-get="/more" hx-trigger="toggle"><summary>lazy</summary></details>`, { path: '/page?x=2' });
  const seen = Object.fromEntries((await controls(page)).map(c => [c.label, c.request]));
  assert.deepEqual(seen, {
    native: 'GET /a', foreign: 'GET https://other.example/b', fragment: undefined, 'other query': 'GET /page',
    mail: undefined, script: undefined, 'htmx link': 'GET /via-htmx', 'hover link': 'GET /native', boosted: 'GET /boosted',
    inert: undefined, js: undefined, 'native form': 'POST /form', one: 'POST /form', two: 'GET /two', reset: undefined,
    own: 'PUT /own', 'htmx form': 'PATCH /hx-form', three: 'PATCH /hx-form', 'change form': 'GET /plain',
    four: 'GET /plain', dlg: undefined, 'dialog form': undefined, five: undefined, search: 'GET /search',
    'plain field': undefined, poller: undefined, 'auto select': 'POST /pick', lazy: 'GET /more' });
});

test('§5.6, §10.3 confirm: what each mark covers, and the sentence', async t => {
  const page = await open(t, `
    <button hx-delete="/x" hx-handrail:confirm="On the button.">a</button>
    <table><tr><th scope="row">Sam</th><td><button hx-delete="/x" hx-handrail:confirm>b</button></td></tr></table>
    <form hx-post="/pay" aria-label="c" hx-handrail:confirm="Pays."><input aria-label="d">
      <input aria-label="e" hx-post="/check"><button>f</button><button type="button">g</button>
      <button hx-post="/other">h</button></form>
    <div hx-handrail:confirm="In a danger zone."><input aria-label="i"><input aria-label="j" hx-post="/check">
      <a href="/k">k</a><button type="button">l</button><details><summary>m</summary></details></div>
    <button hx-post="/x" hx-confirm="From htmx?">n</button>
    <button hx-post="/x" hx-confirm="From htmx?" hx-handrail:confirm="Mark.">o</button>
    <button hx-post="/x" hx-confirm="js:ask()">p</button><button hx-post="/x" hx-confirm="">q</button>
    <div hx-confirm:inherited="Inherited?"><button hx-post="/x">r</button><button type="button">s</button></div>
    <form aria-label="t" action="/t"><button hx-handrail:confirm="On the submitter.">u</button></form>`);
  const seen = Object.fromEntries((await controls(page)).map(c => [c.label, c.confirm]));
  const zone = 'In a danger zone.';
  assert.deepEqual(seen, {
    a: 'On the button.', b: 'Press "b" for "Sam"?', c: 'Pays.', d: undefined, e: undefined, f: 'Pays.', g: undefined,
    h: 'Pays.', i: undefined, j: zone, k: zone, l: zone, m: undefined, n: 'From htmx?', o: 'Mark. From htmx?',
    p: 'Press "p"?', q: undefined, r: 'Inherited?', s: undefined, t: 'On the submitter.', u: 'On the submitter.' });
});

test('§5.6 busy and waitingFor appear once the act side supplies them', async t => {
  const page = await open(t, '<button>a</button><button>b</button>', { exposed: true });
  const seen = await page.evaluate(() => {
    const { later } = htmx.handrail.internals;
    later.busy = control => control.label === 'a';
    later.waitingFor = () => 'Send payment?';
    const { controls, waitingFor } = htmx.handrail.snapshot();
    return [controls.map(c => c.busy), waitingFor];
  });
  assert.deepEqual(seen, [[true, null].map(v => v ?? undefined), 'Send payment?']);
});
