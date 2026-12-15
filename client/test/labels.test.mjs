import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, controls, labels, open } from './helpers.mjs';

test('§5.3 the order: labelledby, aria-label, label, legend, alt, own text, title, placeholder', async t => {
  const page = await open(t, `
    <p id="l1">By</p><p id="l2">reference</p>
    <button aria-labelledby="l1 l2" aria-label="no">no</button>
    <button aria-labelledby="missing" aria-label="By aria-label" title="no">no</button>
    <label for="f1">By label</label><input id="f1" title="no" placeholder="no">
    <label>Wrapped <input placeholder="no"></label>
    <label for="f2">Two</label><label for="f2">labels</label><input id="f2">
    <fieldset><legend>By legend</legend><input type="radio" name="a" aria-label="option"></fieldset>
    <input type="image" alt="By alt" title="no" src="/i">
    <button title="no">Own text</button>
    <input type="button" value="By value" title="no">
    <button title="By title"><svg></svg></button>
    <input title="Field title" placeholder="no">
    <input placeholder="By placeholder">
    <button></button>`);
  assert.deepEqual(await labels(page), ['By reference', 'By aria-label', 'By label', 'Wrapped', 'Two labels',
    'By legend', 'By alt', 'Own text', 'By value', 'By title', 'Field title', 'By placeholder', null]);
});

test('§5.3 submit and reset inputs without a value use the default word', async t => {
  const page = await open(t, '<input type="submit"><input type="reset"><input type="button" title="Plain">');
  assert.deepEqual(await labels(page), ['Submit', 'Reset', 'Plain']);
});

test('§5.3 a form, dialog or details is not labelled by everything inside it', async t => {
  const page = await open(t, `<form><p>Long text</p><button>Go</button></form><form title="Titled"></form>
    <dialog open><p>Dialog text</p></dialog><details open><summary>More</summary><p>Body</p></details>`);
  assert.deepEqual((await controls(page)).map(c => [c.kind, c.label]),
    [['form', null], ['button', 'Go'], ['form', 'Titled'], ['dialog', null], ['details', 'More']]);
});

test('§5.3 a radio group without a labelled box has no label, rather than its first option\'s', async t => {
  const page = await open(t, '<label><input type="radio" name="a" value="1">One</label>');
  const [group] = await controls(page);
  assert.deepEqual([group.label, group.options], [null, [{ label: 'One', value: '1' }]]);
});

test('§5.3 text alternatives inside a control count as its text', async t => {
  const page = await open(t, `<a href="/"><img alt="Home" src="/i"></a><button><svg><title>Delete</title></svg></button>
    <button><img alt="" src="/i">Save</button>`);
  assert.deepEqual(await labels(page), ['Home', 'Delete', 'Save']);
});

test('§5.3 hidden, secret, aria-hidden and unrendered text is left out of a label', async t => {
  const page = await open(t, `<button>Save <span hx-handrail:hidden>HIDDEN</span><span hx-handrail:secret>SECRET</span>
      <span aria-hidden="true">ARIA</span><span style="display:none">NONE</span><span class="htmx-indicator">Saving</span></button>
    <p id="x" hx-handrail:hidden>HIDDEN</p><button aria-labelledby="x">Fallback</button>
    <label>Notes <textarea>DEFAULT</textarea></label>
    <label>Role <select><option>OPTION</option></select></label>
    <p id="y" hidden>Hidden but referenced</p><button aria-labelledby="y">no</button>`);
  assert.deepEqual(await labels(page), ['Save', 'Fallback', 'Notes', 'Role', 'Hidden but referenced']);
});

test('§5.3 whitespace, control and direction characters, block boundaries, and the cut at 120', async t => {
  const page = await open(t, `<button>  Save \n\n now&nbsp;</button><button>a&#x202E;b&#x2066;c&#x200F;d&#x7;e</button>
    <button><div>One</div><div>Two</div></button><button>Sa<b>ve</b></button>
    <button>${'y'.repeat(119)}&#x1F600;z</button>`);
  assert.deepEqual(await labels(page), ['Save now', 'abcde', 'One Two', 'Save', `${'y'.repeat(119)}\u{1F600}`]);
});

test('§5.4 the row name: th scope=row, else the first cell with no control but a link, else the text without controls', async t => {
  const page = await open(t, `<table>
      <tr id="r1"><td>7</td><th scope="row">Sam Example</th><td><button>a</button></td></tr>
      <tr><td><input type="checkbox" aria-label="b"></td><td></td><td>Alex Example</td><td>editor</td></tr>
      <tr><td><button>k</button></td><td><a href="/4">Issue 4</a></td><td>open</td></tr></table>
    <ul><li>Milk <button>c</button> 2 litres</li><li><a href="/">d</a></li></ul>
    <ul><li><form hx-post="/x">Bread <button>h</button></form></li>
      <li><details open><summary>i</summary>Eggs <button>j</button></details></li></ul>
    <article><h3>Post</h3><button>e</button></article>
    <div role="row"><div role="cell">Jo</div><div role="cell"><button>f</button></div></div>
    <button>g</button>`);
  const rows = Object.fromEntries((await controls(page)).map(c => [c.label, c.row]));
  assert.deepEqual(rows, { a: 'Sam Example', b: 'Alex Example', c: 'Milk 2 litres', d: undefined, e: 'Post', f: 'Jo',
    g: undefined, h: 'Bread', i: 'Eggs', j: 'Eggs', k: 'Issue 4', 'Issue 4': 'Issue 4', null: 'Bread' });
});

test('§5.4 row names leave out hidden and secret text, and are cut at 80', async t => {
  const page = await open(t, `<table>
    <tr><th scope="row">Sam <i hx-handrail:hidden>HIDDEN</i><i hx-handrail:secret>SECRET</i></th><td><button>a</button></td></tr>
    <tr><td hx-handrail:hidden>HIDDEN</td><td>Alex</td><td><button>b</button></td></tr>
    <tr><th scope="row">${'z'.repeat(100)}</th><td><button>c</button></td></tr></table>`);
  assert.deepEqual((await controls(page)).map(c => c.row), ['Sam', 'Alex', 'z'.repeat(80)]);
});

test('§5.4 the section: the nearest labelled region, else the closest heading before it in its container', async t => {
  const page = await open(t, `
    <section aria-labelledby="h"><h2 id="h">Members</h2><button>a</button>
      <fieldset><legend>Access</legend><button>b</button></fieldset>
      <section><button>c</button></section></section>
    <div role="region" aria-label="Side"><button>d</button></div>
    <main><h2>Billing</h2><div><div><button>e</button></div></div>
      <div class="card"><h3>Card</h3><p>x</p></div><button>f</button>
      <header><h2>In a header</h2></header><button>g</button></main>
    <dialog open><button>h</button></dialog>
    <dialog open aria-label="Edit"><button>i</button></dialog>`);
  const sections = Object.fromEntries((await controls(page)).filter(c => c.kind === 'button').map(c => [c.label, c.section]));
  assert.deepEqual(sections, { a: 'Members', b: 'Access', c: 'Members', d: 'Side', e: 'Billing', f: 'Billing',
    g: 'In a header', h: undefined, i: 'Edit' });
});

test('§5.4 on a page of 1,000 cards, finding the sections doesn\'t look at every heading for every control', async t => {
  const page = await open(t, Array.from({ length: 1000 }, (_, n) => `<div><h3>Card ${n}</h3><button>Open ${n}</button></div>`).join(''));
  await page.evaluate(() => {
    const { compareDocumentPosition } = Node.prototype;
    window.compared = 0;
    Node.prototype.compareDocumentPosition = function (other) { window.compared += 1; return compareDocumentPosition.call(this, other); };
  });
  const found = await page.evaluate(() => htmx.handrail.query({ section: 'Card 998' }).controls.map(c => c.label));
  assert.deepEqual(found, ['Open 998']);
  const compared = await page.evaluate(() => window.compared);
  assert.ok(compared < 20000, `${compared} comparisons`);
});

test('§5.4 sections leave out hidden and secret text', async t => {
  const page = await open(t, `<h2>Keys <b hx-handrail:secret>SECRET</b></h2><button>a</button>
    <h2 hx-handrail:hidden>HIDDEN</h2><button>b</button>`);
  assert.equal((await control(page, 'a')).section, 'Keys');
  assert.equal((await control(page, 'b')).section, 'Keys');
});
