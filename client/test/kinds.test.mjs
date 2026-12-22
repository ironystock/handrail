import assert from 'node:assert/strict';
import { test } from 'node:test';
import { controls, open, snapshot } from './helpers.mjs';

test('§5.1 every kind, with its verbs, in document order', async t => {
  const types = ['text', 'email', 'search', 'tel', 'url', 'password', 'date', 'time', 'datetime-local', 'month', 'week',
    'number', 'range', 'color', 'nonsense'];
  const page = await open(t, `
    <a href="/a">link</a>
    <button>button</button><input type="submit" value="submit"><input type="button" value="plain">
    <input type="reset" value="reset"><input type="image" alt="image" src="/i.png">
    ${types.map(type => `<input type="${type}" aria-label="${type}">`).join('')}
    <textarea aria-label="textarea"></textarea>
    <input type="file" aria-label="file">
    <input type="checkbox" aria-label="checkbox">
    <fieldset><legend>radios</legend><input type="radio" name="r" value="1"><input type="radio" name="r" value="2"></fieldset>
    <select aria-label="select"><option>1</option></select>
    <details><summary>details</summary>inside</details>
    <dialog open aria-label="dialog">Hi</dialog>
    <form aria-label="form">x</form>
    <div hx-get="/x">action</div>
    ${['button', 'link', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'checkbox', 'radio', 'switch', 'option']
    .map(role => `<div role="${role}">role-${role}</div>`).join('')}`);
  const press = label => [label, label, ['press']];
  assert.deepEqual((await controls(page)).map(c => [c.label, c.kind, c.do]), [
    ['link', 'link', ['follow']],
    ...['button', 'submit', 'plain', 'reset', 'image'].map(label => [label, 'button', ['press']]),
    ...types.map(type => [type, 'text', ['set']]),
    ['textarea', 'text', ['set']],
    ['file', 'file', []],
    ['checkbox', 'toggle', ['set']],
    ['radios', 'choice', ['set']],
    ['select', 'choice', ['set']],
    ['details', 'details', ['open', 'close']],
    ['dialog', 'dialog', ['close']],
    ['form', 'form', ['submit']],
    press('action'),
    ...['button', 'link', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'checkbox', 'radio', 'switch', 'option']
      .map(role => press(`role-${role}`))
  ]);
});

test('§5.1 an htmx element is an action only if its trigger includes a click that starts on it', async t => {
  const page = await open(t, `
    <div hx-get="/x">plain</div>
    <div hx-get="/x" hx-trigger="click">click</div>
    <div hx-get="/x" hx-trigger="load, click delay:1s">both</div>
    <div hx-get="/x" hx-trigger="click from:body">from body</div>
    <div hx-post="/x" hx-trigger="every 900s, click">poll and click</div>
    <span data-hx-delete="/x">data prefix</span>
    <div hx-get="/x" hx-trigger="load delay:900s">load</div>
    <div hx-get="/x" hx-trigger="revealed delay:900s">revealed</div>
    <div hx-get="/x" hx-trigger="intersect delay:900s">intersect</div>
    <div hx-get="/x" hx-trigger="every 900s">every</div>
    <div hx-get="/x" hx-trigger="mouseenter">hover</div>
    <button id="other">other</button>
    <div hx-get="/x" hx-trigger="click from:#other">from other</div>
    <div hx-get="/x" hx-trigger="click from:outside">from outside</div>`);
  assert.deepEqual((await controls(page)).map(c => [c.kind, c.label]), [
    ...['plain', 'click', 'both', 'from body', 'poll and click', 'data prefix'].map(label => ['action', label]),
    ['button', 'other']]);
});

test('§5.1 asking whether htmx initialized an element does not create its _htmx property (§9.2)', async t => {
  const page = await open(t, '<button>Plain</button>');
  await snapshot(page);
  assert.equal(await page.evaluate(() => '_htmx' in document.querySelector('button')), false);
});
