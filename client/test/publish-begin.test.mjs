// A named tool's call is worked out from the page when it begins, not when it arrives (§14.2, §14.3, §10.5). Against a
// stand-in document.modelContext; none of it is a browser's support.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASK, codeOf, gate, pause, question, ready, settled } from './acting.mjs';
import { openPublishing, publish, run } from './webmcp.mjs';

/** Starts a call through WebMCP and doesn't wait; `ended(page, key)` gives its result. */
const later = (page, key, name, input, more = {}) => page.evaluate(([at, tool, given, { aborted }]) => {
  window.calls ??= {};
  window.calls[at] = document.modelContext.executeTool(tool, given, aborted ? { signal: AbortSignal.abort() } : {}).then(JSON.parse);
}, [key, name, input, more]);
const ended = (page, key) => page.evaluate(at => window.calls[at], key);

async function waitFor(check) {
  for (let i = 0; i < 300 && !check(); i++) await new Promise(done => setTimeout(done, 10));
}

const FIRE = '<form id="f" hx-post="/fire" hx-swap="outerHTML" hx-handrail:tool="fire" hx-handrail:description="Fire."><input name="msg" aria-label="Msg"><button>Fire</button></form>';
const ALEX = '<tr><td>Alex</td><td><button hx-post="/del" hx-target="#rows" hx-swap="beforeend" hx-handrail:tool="remove" hx-handrail:description="Remove.">Remove</button></td></tr>';

test('§14.2 a call that waited meets the page as it is when it begins: gone, unpublishable or ambiguous by then', async t => {
  const cases = [
    ['its tool is gone', FIRE, '/fire', FIRE.replace(/ hx-handrail:\w+="[^"]*"/g, ''), { msg: 'b' }, 'gone/not-done'],
    ['it now requires a secret field', FIRE, '/fire', FIRE.replace('<button>', '<input type="password" name="pin" required value="9999"><button>'), { msg: 'b' }, 'gone/not-done'],
    ['its row is now ambiguous', `<table><tbody id="rows">${ALEX}</tbody></table>`, '/del', ALEX, { row: 'Alex' }, 'ambiguous/not-done']
  ];
  for (const [name, html, path, answer, input, code] of cases) {
    const hold = gate();
    let count = 0;
    const page = await openPublishing(t, html, {}, { routes: { [path]: async () => {
      count += 1;
      if (count === 1) await hold.opened;
      return count === 1 ? answer : '';
    } } });
    await publish(page, 'return true;', 'page: false, named: true');
    const tool = name.includes('row') ? 'remove' : 'fire';
    await later(page, 'one', tool, input);
    await waitFor(() => count === 1);
    await later(page, 'two', tool, input);
    await pause(page, 40);
    hold.open();
    assert.deepEqual([codeOf(await ended(page, 'one')), codeOf(await ended(page, 'two'))], ['ok', code], name);
    assert.equal((await settled(page)).length, 1, name);
  }
});

test('§14.2 a field that a page script moves to another form during the call isn\'t set', async t => {
  for (const moves of [true, false]) {
    const page = await openPublishing(t, `<form id="f1" hx-post="/save" hx-swap="none" hx-handrail:tool="edit" hx-handrail:description="Edit.">
      <input id="a" name="a" aria-label="A"><input id="b" name="b" aria-label="B"><button>Save</button></form>
      <form id="other" hx-post="/other" hx-swap="none"><button>Other</button></form>`, {},
    { scripts: ready(moves ? 'a.addEventListener(\'change\', () => b.setAttribute(\'form\', \'other\'));' : '') });
    await publish(page);
    const done = await run(page, 'edit', { a: '1', b: 'moved' });
    const b = await page.evaluate(() => [b.form.id, b.value]);
    assert.deepEqual([codeOf(done), done.error?.step, b], moves ? ['changed/not-done', 2, ['other', '']] : ['ok', undefined, ['f1', 'moved']]);
    assert.deepEqual(await settled(page), moves ? [] : ['POST /save a=1&b=moved']);
  }
});

test('§10.5 busy and aborted come before the tool is looked up, so they tell nothing of it', async t => {
  const row = who => `<tr><td>${who}</td><td>Admin</td><td><button hx-post="/del" hx-swap="none" hx-handrail:tool="remove" hx-handrail:description="Remove.">Remove</button></td></tr>`;
  const page = await openPublishing(t, `<button hx-post="/pay" hx-swap="none" hx-handrail:confirm="Pay?">Pay</button><table>${row('Alice')}${row('Bob')}</table>`,
    {}, { scripts: { '/ask.js': ASK } });
  await publish(page);
  await later(page, 'pay', 'handrail_act', { steps: [{ do: 'press', label: 'Pay' }] });
  await question(page);
  for (const input of [{ row: 'Admin' }, { row: 'Nobody' }, { nope: 1 }]) {
    const busy = await run(page, 'remove', input);
    assert.deepEqual([codeOf(busy), busy.error.candidates], ['busy/not-done', undefined], JSON.stringify(input));
  }
  assert.equal(codeOf(await page.evaluate(() => htmx.handrail.call('no_such_tool', {}))), 'busy/not-done');
  await page.evaluate(() => window.answer(false));
  await ended(page, 'pay');
  await later(page, 'gone', 'remove', { row: 'Nobody' }, { aborted: true });
  assert.equal(codeOf(await ended(page, 'gone')), 'aborted/not-done');
  assert.equal(codeOf(await run(page, 'remove', { row: 'Admin' })), 'ambiguous/not-done', 'the twin: nobody is asked');
  assert.deepEqual(await settled(page), []);
});
