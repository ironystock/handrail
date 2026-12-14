import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, labels, open, resolve, snapshot } from './helpers.mjs';

test('§5.2 only rendered controls are listed', async t => {
  const page = await open(t, `<button>Shown</button>
    <button hidden>hidden attribute</button>
    <div style="display:none"><button>display none</button></div>
    <button style="visibility:hidden">visibility</button>
    <div style="visibility:hidden"><button style="visibility:visible">Visible again</button></div>
    <div style="content-visibility:hidden"><button>content-visibility</button></div>
    <div style="content-visibility:auto;margin-top:9000px"><button>Far below</button></div>
    <details><summary>Closed</summary><button>In closed details</button></details>
    <details open><summary>Open</summary><button>In open details</button></details>
    <button style="opacity:0">Transparent</button>`);
  assert.deepEqual(await labels(page),
    ['Shown', 'Visible again', 'Far below', 'Closed', 'Open', 'In open details', 'Transparent']);
});

test('§5.2 aria-hidden on the control or an ancestor', async t => {
  const page = await open(t, `<button aria-hidden="true">a</button><div aria-hidden="TRUE"><p><button>b</button></p></div>
    <div aria-hidden="false"><button>c</button></div>`);
  assert.deepEqual(await labels(page), ['c']);
});

test('§5.2 an inert control is listed as disabled, and is unreachable', async t => {
  const page = await open(t, `<div inert><button>By attribute</button></div>
    <button style="interactivity:inert">By CSS</button><button>Free</button>`, { exposed: true });
  assert.equal((await control(page, 'By attribute')).disabled, true);
  assert.equal((await control(page, 'Free')).disabled, undefined);
  const why = step => page.evaluate(given => htmx.handrail.internals.whyUnusable(given)?.error.code ?? null, step);
  assert.equal(await why({ do: 'press', label: 'By attribute' }), 'unreachable');
  assert.equal(await why({ do: 'press', label: 'Free' }), null);
  if (await page.evaluate(() => CSS.supports('interactivity', 'inert'))) {
    assert.equal(await why({ do: 'press', label: 'By CSS' }), 'unreachable');
  }
});

test('§5.2 :disabled, a disabled fieldset and aria-disabled', async t => {
  const page = await open(t, `<button disabled>a</button><fieldset disabled><button>b</button></fieldset>
    <button aria-disabled="true">c</button><button aria-disabled="false">d</button>`, { exposed: true });
  const { controls } = await snapshot(page);
  assert.deepEqual(controls.map(c => [c.label, c.disabled]),
    [['a', true], ['b', true], ['c', true], ['d', undefined]]);
  const why = await page.evaluate(() => htmx.handrail.internals.whyUnusable({ do: 'press', label: 'c' }).error);
  assert.deepEqual([why.code, why.outcome, why.control.label], ['disabled', 'not-done', 'c']);
});

test('§5.2 a modal dialog: only it and its controls are listed, and others are unreachable', async t => {
  const page = await open(t, `<button>Behind</button>
    <dialog id="d" aria-label="Edit name"><button>Inside</button></dialog>`, { exposed: true });
  await page.evaluate(() => document.querySelector('#d').showModal());
  const { controls, modal } = await snapshot(page);
  assert.deepEqual(controls.map(c => [c.kind, c.label]), [['dialog', 'Edit name'], ['button', 'Inside']]);
  assert.deepEqual(modal, { ref: controls[0].ref, label: 'Edit name' });
  const { error } = await resolve(page, { do: 'press', label: 'Behind' });
  assert.deepEqual([error.code, error.dialog.label, error.outcome], ['unreachable', 'Edit name', 'not-done']);
  assert.match(error.message, /"Edit name"/);
  assert.equal((await resolve(page, { do: 'press', label: 'Inside' })).control.label, 'Inside');
  assert.equal((await resolve(page, { do: 'press', label: 'Nothing' })).error.code, 'not-found');
  await page.evaluate(() => document.querySelector('#d').close());
  assert.deepEqual(await labels(page), ['Behind']);
});

test('§5.2 a ref from before the dialog opened is unreachable, not gone', async t => {
  const page = await open(t, '<button>Behind</button><dialog id="d" aria-label="Edit"></dialog>', { exposed: true });
  const { ref } = await control(page, 'Behind');
  await page.evaluate(() => document.querySelector('#d').showModal());
  assert.equal((await resolve(page, { do: 'press', ref })).error.code, 'unreachable');
});

test('§5.2 a dialog opened without showModal hides nothing', async t => {
  const page = await open(t, '<button>Beside</button><dialog open aria-label="Note"><button>Inside</button></dialog>');
  assert.equal((await snapshot(page)).modal, null);
  assert.deepEqual(await labels(page), ['Beside', 'Note', 'Inside']);
});

test('§5.2 a modal dialog escapes an inert ancestor', async t => {
  const page = await open(t, '<div inert><dialog id="d" aria-label="D"><button>Inside</button></dialog></div>');
  await page.evaluate(() => document.querySelector('#d').showModal());
  assert.equal((await control(page, 'Inside')).disabled, undefined);
});

test('§5.2 a hidden modal dialog: nothing is listed, and no answer says what it is', async t => {
  const page = await open(t, `<button>Behind</button>
    <dialog id="d" aria-label="Approve payment" hx-handrail:hidden><p role="status">Pay 5?</p><button>Yes</button></dialog>`,
  { exposed: true });
  await page.evaluate(() => document.querySelector('#d').showModal());
  const result = await snapshot(page);
  assert.deepEqual([result.modal, result.controls, result.more, result.messages], [{ hidden: true }, [], 0, []]);
  const behind = await resolve(page, { do: 'press', label: 'Behind' });
  assert.equal(behind.error.code, 'unreachable');
  assert.ok(!JSON.stringify(behind).includes('Approve'));
  assert.equal('dialog' in behind.error, false);
  const hidden = await resolve(page, { do: 'press', label: 'Yes' });
  const missing = await resolve(page, { do: 'press', label: 'Nix' });
  assert.deepEqual(JSON.parse(JSON.stringify(hidden).replace('Yes', 'Nix')), missing);
});

test('§5.2, §21.1 of several modal dialogs the top one counts, in either document order', async t => {
  const page = await open(t, `<dialog id="a" aria-label="A"><button>In A</button></dialog>
    <dialog id="b" aria-label="B"><button>In B</button></dialog>`);
  for (const [first, second, label] of [['a', 'b', 'B'], ['b', 'a', 'A']]) {
    await page.evaluate(ids => ids.forEach(id => document.getElementById(id).showModal()), [first, second]);
    assert.equal((await snapshot(page)).modal.label, label);
    assert.deepEqual(await labels(page), [label, `In ${label}`]);
    await page.evaluate(() => document.querySelectorAll('dialog').forEach(dialog => dialog.close()));
  }
});

test('§5.2 a hidden modal dialog counts even when a visible one is open too', async t => {
  const page = await open(t, `<dialog id="a" aria-label="A"><button>In A</button></dialog>
    <dialog id="b" hx-handrail:hidden><button>Yes</button></dialog>`);
  await page.evaluate(() => ['a', 'b'].forEach(id => document.getElementById(id).showModal()));
  const { modal, controls } = await snapshot(page);
  assert.deepEqual([modal, controls], [{ hidden: true }, []]);
});

test('§5.2 a fullscreen element also matches :modal, and blocks nothing', async t => {
  const page = await open(t, '<button id="go">Outside</button><div id="full"><button>Inside</button></div>');
  await page.evaluate(() => {
    document.querySelector('#go').onclick = () => document.querySelector('#full').requestFullscreen();
  });
  await page.click('#go');
  await page.waitForFunction(() => document.querySelector('#full').matches(':modal'));
  assert.equal((await snapshot(page)).modal, null);
  assert.deepEqual(await labels(page), ['Outside', 'Inside']);
});
