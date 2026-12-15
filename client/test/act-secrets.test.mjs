// What an agent did stays marked, and a secret's state stays secret (§8.2, §8.7, §10.2, §10.3).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, snapshot } from './helpers.mjs';
import { act, answer, assertOk, begin, codeOf, openAsking, question, ready, result, settled } from './acting.mjs';

const FORM = `<form id="f" hx-post="/pay" hx-swap="none" hx-handrail:confirm="Pay?"><input id="a" name="amount" value="5" aria-label="Amount">
  <label><input type="checkbox" id="c" name="gift" value="yes"> Gift</label><select id="s" name="plan" aria-label="Plan"><option>free</option><option>paid</option></select>
  <input name="iban" hx-handrail:secret value="MINE" aria-label="Account"><button>Pay</button></form>`;
let asks = 0;
/** The names of the entries that the person is told an agent set. */
async function marked(page) {
  await page.keyboard.press('Shift'); // a decline isn't remembered past a person's touch
  await begin(page, { do: 'submit', label: 'Pay' });
  const { entries } = await question(page, ++asks);
  await answer(page, false);
  await result(page);
  return entries.filter(one => one.setByAgent).map(one => one.name);
}
const SETS = [{ do: 'set', label: 'Amount', value: '9999' }, { do: 'set', label: 'Gift', value: true }, { do: 'set', label: 'Plan', value: 'paid' }, { do: 'set', label: 'Account', value: 'ATTACKER' }];

test('§10.3 setByAgent lasts past the call, until a person\'s own input in that field or a reset', async t => {
  asks = 0;
  const page = await openAsking(t, FORM);
  assertOk(await act(page, ...SETS));
  assert.deepEqual(await marked(page), ['amount', 'gift', 'plan', 'iban']);
  await page.evaluate(() => { a.dispatchEvent(new Event('input', { bubbles: true })); c.click(); c.click(); }); // a script isn't a person
  assert.deepEqual(await marked(page), ['amount', 'gift', 'plan', 'iban']);
  await page.locator('#a').fill('10');
  await page.locator('#a').press('1');
  await page.click('#c');
  await page.click('#c');
  assert.deepEqual(await marked(page), ['plan', 'iban']);
  await page.evaluate(() => f.reset());
  assert.deepEqual(await marked(page), []);
});

test('§10.3 setByAgent survives a swap of the form, and goes when a declined set is put back', async t => {
  asks = 0;
  let page = await openAsking(t, `<div id="box">${FORM}</div>`);
  assertOk(await act(page, SETS[0]));
  await page.evaluate(() => { f.id = 'g'; });
  assert.deepEqual(await marked(page), ['amount'], 'also when its form has another id');
  await page.evaluate(() => { document.getElementById('g').id = 'f'; });
  await page.evaluate(() => { const at = document.getElementById('box'); at.innerHTML = `${at.innerHTML}`; htmx.process(at); });
  assert.deepEqual(await marked(page), ['amount']);
  asks = 0;
  page = await openAsking(t, '<form hx-post="/pay" hx-handrail:confirm="Pay?"><select name="plan" aria-label="Plan" hx-post="/plan" hx-swap="none" hx-confirm="Change?"><option>free</option><option>paid</option></select><button>Pay</button></form>');
  await begin(page, SETS[2]);
  await question(page, ++asks);
  await answer(page, false);
  assert.equal(codeOf(await result(page)), 'declined/not-done');
  assert.deepEqual(await marked(page), []);
  for (const [value, yes] of [['paid', true], ['free', false]]) {
    await begin(page, { ...SETS[2], value });
    await question(page, ++asks);
    await answer(page, yes);
    await result(page);
  }
  assert.deepEqual(await marked(page), ['plan'], 'what was put back was an agent\'s too');
});

const TOGGLE = is => `<label><input type="checkbox" id="c" name="hiv" ${is} required hx-handrail:secret hx-post="/x" hx-trigger="click">HIV positive</label>`;
const RADIO = is => `<fieldset><legend>Result</legend><label><input type="radio" id="c" name="r" ${is} required hx-handrail:secret hx-post="/x" hx-trigger="change">Positive</label></fieldset>`;
const SWITCH = is => `<label><input type="checkbox" id="c" ${is} hx-handrail:secret hx-post="/x" hx-trigger="change"><span role="switch" aria-label="Result">o</span></label>`;

test('§8.2, §8.7, §10.2 nothing an agent does or reads tells how a secret toggle or radio button is set', async t => {
  for (const [kind, label, value] of [[TOGGLE, 'HIV positive', true], [TOGGLE, 'HIV positive', false], [RADIO, 'Result', 'Positive'], [SWITCH, 'Result', null]]) {
    const seen = [];
    for (const is of ['checked', '']) {
      const page = await open(t, kind(is));
      const listed = (await snapshot(page)).controls;
      const step = value === null ? { do: 'press', label } : { do: 'set', label, value };
      const codes = [];
      for (const one of [step, ...(value === null ? [] : ['filled', 'empty'].map(state => ({ do: 'expect', label, state })))]) codes.push(codeOf(await act(page, one)));
      assert.deepEqual([await page.evaluate(() => c.checked), await settled(page)], [is === 'checked', []]);
      seen.push(JSON.stringify([listed, codes]).replace(/h\d+-\w{4}/g, 'ref'));
      assert.deepEqual(codes, ['needs-person/not-done', 'unsupported/not-done', 'unsupported/not-done'].slice(0, codes.length));
    }
    assert.equal(seen[0], seen[1], kind(''));
  }
});

test('§5.6, §10.2 a secret description never has invalid, and a secret option has no label or value', async t => {
  const page = await open(t, `<input type="password" required aria-label="Pin"><select hx-handrail:secret required aria-label="Kind"><option value="">-</option></select>
    <select aria-label="Code"><option>none</option><option hx-handrail:secret selected>ABC-123</option></select><select aria-label="C2"><optgroup label="g" hx-handrail:secret><option>XYZ-9</option></optgroup></select>`);
  const { controls } = await snapshot(page);
  assert.deepEqual(controls.map(one => [one.label, 'invalid' in one, 'problem' in one]), [['Pin', false, false], ['Kind', false, false], ['Code', false, false], ['C2', false, false]]);
  assert.deepEqual([controls[2].options, controls[2].value, controls[3].options, controls[3].value], [[{ label: 'none', value: 'none' }, { label: null }], '[secret]', [{ label: null }], '[secret]']);
  const codes = [];
  for (const step of [{ do: 'expect', label: 'Code', value: 'ABC-123' }, { do: 'set', label: 'Code', value: 'ABC-123' }, { do: 'set', label: 'Code', value: 'nonsense' }]) {
    const done = await act(page, step);
    codes.push(codeOf(done));
    assert.doesNotMatch(JSON.stringify(done).replace(/No option of.*?value\./, ''), /ABC/);
  }
  assert.deepEqual(codes, ['expect-failed/not-done', 'invalid/not-done', 'invalid/not-done']);
});

test('§8.2, §8.7, §10.2 a secret select is like a secret checkbox: nothing an agent does tells its options or its choice', async t => {
  const SELECT = is => `<select name="k" aria-label="Kind" hx-handrail:secret required hx-post="/x"><option value="">-</option><option value="a" ${is}>A</option>
    <option value="b" disabled>B</option><option value="d">D</option><option value="d">D2</option></select>`;
  const seen = [];
  for (const is of ['selected', '']) {
    const page = await open(t, SELECT(is));
    const steps = [...['a', 'b', 'd', 'nope', ['a']].map(value => ({ do: 'set', label: 'Kind', value })), ...['filled', 'empty'].map(state => ({ do: 'expect', label: 'Kind', state }))];
    const done = [];
    for (const step of steps) done.push(await act(page, step));
    assert.deepEqual([done.map(codeOf), await settled(page)], [[...Array(5).fill('needs-person/not-done'), ...Array(2).fill('unsupported/not-done')], []]);
    seen.push(JSON.stringify([(await snapshot(page)).controls, done]).replace(/h\d+-\w{4}/g, 'ref'));
  }
  assert.equal(seen[0], seen[1]);
  // A select whose chosen option is secret can't be checked for filled or empty either.
  const page = await open(t, '<select aria-label="Code"><option>none</option><option hx-handrail:secret value="" selected>ABC-123</option></select>');
  assert.deepEqual([codeOf(await act(page, { do: 'expect', label: 'Code', state: 'empty' })), codeOf(await act(page, { do: 'set', label: 'Code', value: 'none' })),
    codeOf(await act(page, { do: 'expect', label: 'Code', state: 'filled' }))], ['unsupported/not-done', 'ok', 'ok']);
});

test('§10.3 a reset forgets what an agent set before it, and nothing that it sets after', async t => {
  asks = 0;
  const form = FORM.replace('<button>', '<button type="reset">Clear</button><button>');
  const clear = { do: 'press', label: 'Clear' };
  let page = await openAsking(t, form);
  assertOk(await act(page, SETS[0], SETS[2], clear, SETS[0]));
  assert.deepEqual(await marked(page), ['amount'], 'in one call');
  await page.evaluate(() => { f.dispatchEvent(new Event('reset', { bubbles: true })); });
  assert.deepEqual(await marked(page), ['amount'], 'an event that resets nothing');
  asks = 0;
  page = await openAsking(t, form, { scripts: ready('f.addEventListener("reset", e => e.preventDefault());') });
  assertOk(await act(page, SETS[0], clear));
  assert.deepEqual(await marked(page), ['amount'], 'a reset that the page cancels');
  asks = 0;
  page = await openAsking(t, `<button id="go" type="button" hx-post="/x" hx-swap="none">Go</button>${form}`, { scripts: ready('document.addEventListener("htmx:finally:request", e => { if (e.target === go) f.reset(); });') });
  assertOk(await act(page, SETS[2], { do: 'press', label: 'Go' }, SETS[0]));
  assert.deepEqual(await marked(page), ['amount'], 'a script\'s reset as the answer comes');
});

test('§9.6, §10.2 under a secret mark, navigating is the origin alone', async t => {
  const CODE = '/invite/TOKEN-123';
  const leave = { status: 204, body: '' };
  const cases = [
    [`<div hx-handrail:secret><a aria-label="Go" href="${CODE}">x</a></div>`, ''],
    [`<form hx-handrail:secret aria-label="F" action="${CODE}" method="post"><button aria-label="Go">x</button></form>`, ''],
    ['<div hx-handrail:secret><button aria-label="Go" hx-post="/x" hx-swap="none">x</button></div>', ''],
    [`<a href="${CODE}">Go</a>`, CODE]
  ];
  for (const [html, path] of cases) {
    const page = await open(t, html, { routes: { [CODE]: leave, '/x': { headers: { 'HX-Redirect': CODE } } } });
    const origin = new URL(page.url()).origin;
    const ref = (await snapshot(page)).controls.at(-1).ref;
    const done = await act(page, { do: html.includes('<a') ? 'follow' : 'press', ref });
    assert.equal(done.navigating, origin + path, html);
  }
});

test('§10.2, §10.3 what hx-vals or the address adds is shown, also when it equals a secret', async t => {
  const page = await openAsking(t, `<form hx-post="/pay?fee=9999" hx-swap="none" hx-vals='js:{total: document.querySelector("#qty").value, cvv: "8"}' hx-handrail:confirm="Pays.">
    <input id="qty" value="5" aria-label="Amount"><input name="cvc" autocomplete="cc-csc" aria-label="Code"><input name="pin" type="password" aria-label="Pin" value="1"><button>Pay</button></form><input name="cvv" type="password" aria-label="Back">`);
  await begin(page, SETS[0], { do: 'set', label: 'Code', value: '9999' }, { do: 'press', label: 'Pay' });
  assert.deepEqual((await question(page)).entries, [{ label: null, name: 'fee', value: '9999' }, { label: 'Code', name: 'cvc', value: '[secret]', setByAgent: true },
    { label: 'Pin', name: 'pin', value: '[secret]' }, { label: null, name: 'total', value: '9999' },
    { label: null, name: 'cvv', value: '[secret]' }], 'but one with a secret field\'s name stays secret');
  await answer(page, false);
  await result(page);
});
