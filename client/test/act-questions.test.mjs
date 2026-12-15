// A question describes the choice that was made, its answer holds only while that stays true, and it can't be answered by
// the click that answered the last one (§8.2, §10.3).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, sent, swap } from './helpers.mjs';
import { act, answer, assertOk, begin, codeOf, openAsking, pause, press, question, ready, result, settled } from './acting.mjs';

const ROLE = (one, two) => `<fieldset><legend>Role</legend><label><input type="radio" name="role" value="v" ${one}>Viewer</label>
  <label><input type="radio" name="role" value="o" ${two}>Owner</label></fieldset>`;
const set = (label, value) => ({ do: 'set', label, value });

test('§10.3 a radio button is asked about in its own words, never in another\'s', async t => {
  const READ = 'hx-handrail:confirm="Gives read access."';
  const FULL = 'hx-handrail:confirm="Gives full control."';
  const POST = 'hx-post="/role" hx-swap="none"';
  const cases = [
    [`${READ} ${POST}`, `${FULL} ${POST}`, 'Gives full control.'],
    [READ, FULL, 'Gives full control.'],
    // The mark is on the group, so it still asks. But what it says is about the other button.
    [`${READ} ${POST}`, POST, 'Set "Role" to "Owner (o)"?'],
    [READ, '', 'Set "Role" to "Owner (o)"?'],
    [`hx-confirm="Read access?" ${POST}`, `hx-confirm="Full control?" ${POST}`, 'Full control?'],
    [`hx-confirm="Read access?" ${POST}`, '', 'Set "Role" to "Owner (o)"?']
  ];
  for (const [one, two, sentence] of cases) {
    const page = await openAsking(t, ROLE(one, two));
    await begin(page, set('Role', 'Owner'));
    assert.equal((await question(page)).sentence, sentence, one + two);
    await answer(page, false);
    assert.equal(codeOf(await result(page)), 'declined/not-done');
    assert.deepEqual(await settled(page), []);
  }
});

test('§10.3 a choice is shown, and put to allow, as the option that was found, not as the agent wrote it', async t => {
  const page = await openAsking(t, `<label>Change <select name="change" hx-handrail:confirm><option value="0">none</option><option value="3">-50%</option></select></label>
    <label>Who <select name="who" multiple hx-handrail:confirm><option value="1">Ann</option><option>Bo</option></select></label>`,
  { scripts: { '/rule.js': 'window.ruled = []; htmx.handrail.use({ allow: ({ value }) => { ruled.push(value); return true; } });' } });
  const cases = [['Change', '+50 %', '-50% (3)', 'Set "Change" to "-50% (3)"?'], ['Who', ['bo', '1'], ['Ann (1)', 'Bo'], 'Set "Who" to "Ann (1)", "Bo"?'], ['Who', [], [], 'Set "Who" to nothing?']];
  for (const [i, [label, written, value, sentence]] of cases.entries()) {
    await begin(page, set(label, written));
    const asked = await question(page, i + 1);
    assert.deepEqual([asked.value, asked.sentence], [value, sentence]);
    await answer(page, true);
    assertOk(await result(page));
  }
  assert.deepEqual(await page.evaluate(() => ruled), cases.map(([, , value]) => value));
  // A no holds for the option, however it is written the next time.
  await begin(page, set('Change', 'none'));
  await question(page, 4);
  await answer(page, false);
  assert.equal(codeOf(await result(page)), 'declined/not-done');
  assert.equal(codeOf(await act(page, set('Change', ' NONE'))), 'declined/not-done');
});

test('§10.3 a multiple select that an agent emptied is among the entries, though it sends nothing', async t => {
  for (const way of ['hx-post="/save"', 'action="/save" method="post"']) {
    const page = await openAsking(t, `<form ${way} hx-handrail:confirm="Saves."><select multiple name="r" aria-label="Reviewers"><option selected>Ann</option></select>
      <select multiple name="q" aria-label="Others"><option>Bo</option></select><button>Save</button></form>`);
    await begin(page, set('Reviewers', []), press('Save'));
    assert.deepEqual((await question(page)).entries, [{ label: 'Reviewers', name: 'r', value: '', setByAgent: true }], way);
    await answer(page, false);
    await result(page);
  }
});

test('§10.3 a yes is void when anything that the person was shown has changed', async t => {
  const pane = (who, more = '') => `<div data-user="${who}"><h2>${who}</h2>${more}<button type="button" hx-handrail:confirm="Removes this user.">Remove</button></div>`;
  const amount = (value, label = 'Amount') => `<input aria-label="${label}" value="${value}" hx-handrail:confirm="Changes it.">`;
  const form = label => `<form action="/pay" method="post" hx-handrail:confirm="Pays."><input name="a" value="5" aria-label="${label}"><button>Pay</button></form>`;
  const cases = [
    ['the section', pane('Sam'), pane('Alex'), 'Remove', 'changed/not-done'],
    ['what an entry is called', form('Amount'), form('Tip'), 'Pay', 'changed/not-done'],
    ['nothing that was shown', pane('Sam'), pane('Sam', '<p>Seen just now</p>'), 'Remove', 'ok'],
    ['only what the field holds, which wasn\'t shown', amount(1), amount(2), 'Amount', 'ok']
  ];
  for (const [name, before, after, label, code] of cases) {
    const page = await openAsking(t, `<div id="pane">${before}</div>`, { routes: { '/pane': after },
      scripts: ready('window.removed = []; document.addEventListener("click", e => { const at = e.target.closest("[data-user]"); if (at) removed.push(at.dataset.user); });') });
    await begin(page, label === 'Amount' ? set(label, '3') : press(label));
    await question(page);
    await swap(page, '/pane', '#pane', 'innerHTML');
    await answer(page, true);
    assert.deepEqual([codeOf(await result(page)), await page.evaluate(() => removed)], [code, code === 'ok' && label === 'Remove' ? ['Sam'] : []], name);
    assert.ok(!sent().some(line => line.startsWith('POST')), name);
  }
});

test('§10.3 a question opens no sooner than 500 ms after the last answer, so a double-click answers one', async t => {
  const two = `<button hx-post="/draft" hx-swap="none" hx-handrail:confirm="Saves.">Save</button><button hx-delete="/all" hx-swap="none" hx-handrail:confirm="Deletes.">Delete</button>`;
  for (const yes of [true, false]) {
    const page = await openAsking(t, two);
    const gap = await page.evaluate(async yes => {
      const both = ['Save', 'Delete'].map(label => htmx.handrail.act({ steps: [{ do: 'press', label }] }));
      while (asked.length < 1) await new Promise(done => setTimeout(done));
      const from = performance.now();
      answer(yes);
      while (asked.length < 2) await new Promise(done => setTimeout(done));
      const to = performance.now();
      answer(false);
      await Promise.all(both);
      return to - from;
    }, yes);
    assert.ok(gap >= 499 && gap < 900, `${gap} ms`);
  }
  const page = await open(t, `${two}<dialog id="d" hx-handrail:hidden><p id="p"></p><button id="yes">Yes</button></dialog>`, { scripts:
    ready('htmx.handrail.use({ confirm: ({ sentence }) => new Promise(ok => { p.textContent = sentence; d.showModal(); yes.onclick = e => { if (e.isTrusted) { d.close(); ok(true); } }; }) });') });
  await begin(page, press('Save'), press('Delete'));
  await page.locator('#yes').dblclick({ delay: 60 });
  await pause(page, 700);
  assert.deepEqual([await page.textContent('#p'), await settled(page)], ['Deletes.', ['POST /draft']]);
  await page.click('#yes');
  assertOk(await result(page));
});

test('§10.3 a person\'s edit in one form leaves the mark on the same name in another', async t => {
  const formA = value => `<form><label>Wire <input id="a" name="amount" value="${value}"></label><button hx-post="/wire" hx-include="closest form" hx-swap="none" hx-handrail:confirm="Wire?">Send</button></form>`;
  const page = await openAsking(t, `<div id="slot">${formA(1)}</div><form><label>Note <input id="b" name="amount" value="5"></label></form>`, { routes: { '/a': formA(9999) } });
  assertOk(await act(page, set('Wire', '9999')));
  await swap(page, '/a', '#slot', 'innerHTML');
  const shown = async n => {
    await begin(page, press('Send'));
    const { entries } = await question(page, n);
    await answer(page, false);
    await result(page);
    return entries;
  };
  for (const [n, at, marked] of [[1, '#b', true], [2, '#a', false]]) {
    await page.click(at);
    await page.keyboard.type('0');
    assert.deepEqual((await shown(n)).map(one => one.setByAgent), [marked || undefined], at);
  }
});

const DIALOG = ready(`window.asked = [];
  htmx.handrail.use({ confirm: given => new Promise(answer => {
    asked.push(given);
    no.onclick = e => { if (e.isTrusted) { dlg.close(); answer(false); } };
    dlg.showModal();
  }) });`);

test('§10.3 a press or key in the client\'s own question doesn\'t count as touching the page, and a step that was declined asks nothing more', async t => {
  const page = await open(t, `<button hx-post="/a" hx-swap="none" hx-handrail:confirm="A?">A</button><button hx-post="/b" hx-swap="none" hx-handrail:confirm="B?">B</button>
    <button id="go" type="button">Go</button><p hx-post="/1" hx-trigger="click from:#go" hx-swap="none" hx-handrail:confirm="One?"></p><p hx-post="/2" hx-trigger="click from:#go" hx-swap="none" hx-handrail:confirm="Two?"></p>
    <dialog id="dlg" hx-handrail:hidden><button id="no" type="button">No</button></dialog>`, { scripts: DIALOG });
  const count = () => page.evaluate(() => asked.length);
  // Runs a press, and says no to every question it asks.
  const run = async label => {
    let seen = await count();
    await begin(page, press(label));
    while (!(await page.evaluate(() => window.isDone))) {
      await page.waitForFunction(n => window.isDone || asked.length > n, seen);
      if (await count() > seen) {
        seen += 1;
        await page.keyboard.press('Shift'); // in the question, so it doesn't count
        await page.click('#no');
      }
    }
    return codeOf(await result(page));
  };
  assert.deepEqual([await run('A'), await run('B'), await run('A'), await run('Go')], Array(4).fill('declined/not-done'));
  assert.deepEqual([await count(), await settled(page)], [3, []]);
  await page.keyboard.press('Shift'); // the person's own touch, outside a question
  assert.deepEqual([await run('A'), await count()], ['declined/not-done', 4]);
});
