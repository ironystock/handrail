import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks, open, sent, snapshot, without } from './helpers.mjs';
import { act, answer, assertOk, begin, cancel, codeOf, openAsking, pause, question, ready, result, settled } from './acting.mjs';

const REMOVE = `<table><tr id="m1"><th scope="row">Sam</th><td><button hx-delete="/m/1?soft=1" hx-target="closest tr" hx-swap="delete"
  hx-handrail:confirm="Removes Sam.">Remove</button></td></tr></table>`;
const remove = { do: 'press', label: 'Remove' };

test('§10.3 hold: nothing is sent while the person is asked, and one approval sends it once', async t => {
  const page = await openAsking(t, REMOVE);
  await begin(page, remove);
  const asked = await question(page);
  assert.deepEqual({ ...asked, control: without(asked.control, 'ref') }, {
    sentence: 'Removes Sam.', do: 'press', control: { kind: 'button', label: 'Remove', row: 'Sam' },
    request: { method: 'DELETE', path: '/m/1' }, entries: [{ label: null, name: 'soft', value: '1' }], via: 'page' });
  assert.equal((await snapshot(page)).waitingFor, 'Removes Sam.');
  assert.deepEqual(await settled(page), []);
  await answer(page, true);
  const done = await result(page);
  assertOk(done);
  assert.deepEqual(done.steps[0].requests, [{ method: 'DELETE', path: '/m/1', status: 204, approvedBy: 'person' }]);
  assert.deepEqual([await settled(page), marks()[1]], [['DELETE /m/1?soft=1'], 'agent']);
  assert.equal(await page.evaluate(() => window.asked.length), 1);
  assert.equal((await snapshot(page)).waitingFor, null);
});

test('§10.3 decline, and anything else that isn\'t true', async t => {
  for (const said of [false, 'yes', 1, null]) {
    const page = await openAsking(t, REMOVE, { routes: { '/m/1': '' } });
    await begin(page, remove);
    await question(page);
    await answer(page, said);
    const done = await result(page);
    assert.equal(codeOf(done), 'declined/not-done');
    assert.deepEqual([done.steps[0].requests, done.gone], [[], []]);
    assert.deepEqual(await settled(page), []);
    await page.click('button'); // the queue is free, and a person isn't asked
    await page.waitForFunction(() => !document.querySelector('button'));
    assert.deepEqual([sent().at(-1), marks().at(-1)], ['DELETE /m/1?soft=1', null]);
  }
});

test('§10.3 a handler that throws or rejects: declined, and nothing is sent', async t => {
  for (const handler of ['() => { throw new Error("broken"); }', '() => Promise.reject(new Error("broken"))']) {
    const page = await open(t, REMOVE, { scripts: { '/ask.js': `htmx.handrail.use({ confirm: ${handler} });` }, allow: /broken/ });
    assert.equal(codeOf(await act(page, remove)), 'declined/not-done');
    assert.deepEqual(await settled(page), []);
  }
});

test('§10.3 no answer within confirmTimeout: needs-person, the handler is told, and a later answer is ignored', async t => {
  const page = await openAsking(t, REMOVE, { config: '{"handrail": {"confirmTimeout": 150}}' });
  assert.equal(codeOf(await act(page, remove)), 'needs-person/not-done');
  assert.equal(await page.evaluate(() => window.withdrawn), 1);
  await answer(page, true);
  assert.deepEqual(await settled(page), []);
});

test('§9.5 waiting for a person doesn\'t use up the step\'s time', async t => {
  const page = await openAsking(t, REMOVE, { config: '{"handrail": {"timeout": 200}}' });
  await begin(page, remove);
  await question(page);
  await pause(page, 400);
  await answer(page, true);
  assertOk(await result(page), ['DELETE /m/1 204']);
});

test('§10.3 step 4, §9.5 cancelling during a hold drops the request, and a later yes does nothing', async t => {
  const page = await openAsking(t, REMOVE);
  await begin(page, remove);
  await question(page);
  await cancel(page);
  assert.equal(codeOf(await result(page)), 'aborted/not-done');
  assert.equal(await page.evaluate(() => window.withdrawn), 1);
  await answer(page, true);
  assert.deepEqual(await settled(page), []);
  await page.click('button');
  await settled(page);
  assert.equal(sent()[1], 'DELETE /m/1?soft=1', 'the queue is free');
});

test('§10.3 step 4 a newer request with replace drops the held one', async t => {
  const page = await openAsking(t, '<button hx-post="/x" hx-sync="this:replace" hx-handrail:confirm="Sure?">Go</button>');
  await begin(page, { do: 'press', label: 'Go' });
  await question(page);
  await page.click('button');
  assert.equal(codeOf(await result(page)), 'aborted/not-done');
  assert.deepEqual([await settled(page), marks()[0]], [['POST /x'], null]);
});

test('§10.3 no handler: needs-person before anything is written or dispatched', async t => {
  const page = await open(t, `${REMOVE}<label>Plan <select hx-post="/plan" name="p" hx-confirm="Change it?"><option>a</option><option>b</option></select></label>
    <label>Mail <input name="m"></label><p hx-post="/from" hx-trigger="change from:[name=m]" hx-handrail:confirm></p>
    <form aria-label="Pay" action="/pay" method="post" hx-handrail:confirm="Pays."><button>Send</button></form>`,
  { scripts: { '/seen.js': 'window.seen = 0; for (const n of ["click", "input", "change", "submit"]) addEventListener(n, () => { seen += 1; }, true);' } });
  for (const step of [remove, { do: 'set', label: 'Plan', value: 'b' }, { do: 'set', label: 'Mail', value: 'x' }, { do: 'submit', label: 'Pay' }, { do: 'press', label: 'Send' }]) {
    const { error } = await act(page, step);
    assert.equal(`${error.code}/${error.outcome}`, 'needs-person/not-done', JSON.stringify(step));
    assert.match(error.message, /[Aa]sk the person/);
  }
  assert.deepEqual([await page.evaluate(() => window.seen), await page.inputValue('select'), await page.inputValue('[name=m]')], [0, 'a', '']);
  assert.deepEqual(await settled(page), []);
});

test('§10.3 window.confirm never runs for a linked request, and still does for a person\'s', async t => {
  const page = await openAsking(t, '<button hx-post="/x" hx-confirm="Really?">Go</button>', {
    scripts: { '/native.js': 'window.native = 0; window.confirm = () => { native += 1; return true; };' } });
  await begin(page, { do: 'press', label: 'Go' });
  assert.equal((await question(page)).sentence, 'Really?');
  await answer(page, true);
  assertOk(await result(page), ['POST /x 204']);
  assert.equal(await page.evaluate(() => window.native), 0);
  await page.click('button');
  await settled(page);
  assert.equal(await page.evaluate(() => window.native), 1);
});

test('§10.3 where a mark stands decides what it covers', async t => {
  const covered = async (markup, step, options = {}) => {
    const page = await open(t, markup, { scripts: { '/ask.js': 'window.asked = []; htmx.handrail.use({ confirm: async s => { asked.push(s.sentence); return true; } });', ...options.scripts } });
    await act(page, step);
    return page.evaluate(() => window.asked);
  };
  const form = inner => `<form id="f" aria-label="Pay" hx-post="/pay" hx-handrail:confirm="Form.">${inner}</form>`;
  const press = { do: 'press', label: 'Go' };
  const set = { do: 'set', label: 'Name', value: 'x' };
  const field = '<label>Name <input name="n" hx-post="/check"></label>';
  assert.deepEqual(await covered(form('<button>Go</button>'), press), ['Form.'], 'submitting the form');
  assert.deepEqual(await covered(form('<button type="button" hx-post="/b">Go</button>'), press), ['Form.'], 'its button\'s own request');
  assert.deepEqual(await covered(form(`${field}<button>Go</button>`), set), [], 'not its fields\' own');
  assert.deepEqual(await covered(`<section hx-handrail:confirm="Section.">${field}</section>`, set), ['Section.'], 'a container covers fields too');
  assert.deepEqual(await covered('<section hx-handrail:confirm="Section."><button hx-get="/b">Go</button></section>', press), ['Section.']);
  assert.deepEqual(await covered('<section hx-handrail:confirm="Section."><label>Name <input></label></section>', set), [], 'but not a native set');
  assert.deepEqual(await covered('<section hx-handrail:confirm="Section."><button type="button">Go</button></section>', press), ['Section.'], 'and a native press');
  assert.deepEqual(await covered('<button id="b" type="button" hx-handrail:confirm="Button.">Go</button><p hx-post="/p" hx-trigger="click from:#b"></p>', press),
    ['Button.', 'Button.'], 'the press, and the request that another element makes of it, asked about on their own');
  assert.deepEqual(await covered('<button id="b" type="button">Go</button><section data-hx-handrail:confirm:inherited="Section."><p hx-post="/p" hx-trigger="click from:#b"></p></section>', press), ['Section.']);
  assert.deepEqual(await covered('<form hx-post="/p"><button hx-handrail:confirm="Default.">Go</button></form>', press), ['Default.'], 'the submitter\'s mark');
  assert.deepEqual(await covered('<button hx-post="/p" hx-handrail:confirm="Mine." hx-confirm="Theirs?">Go</button>', press), ['Mine. Theirs?'], 'both sentences');
  assert.deepEqual(await covered('<button hx-post="/p" hx-confirm="">Go</button>', press), [], 'an empty hx-confirm asks nothing');
  assert.deepEqual(await covered('<ul><li>Sam <button hx-post="/p" hx-handrail:confirm>Go</button></li></ul>', press), ['Press "Go" for "Sam"?'], 'an empty mark is still a mark');
});

/** A handler that says no, and what it was asked. */
const NO = { '/no.js': 'window.asked = []; window.no = async ({ sentence }) => { asked.push(sentence); return false; };' };

test('§5.6, §10.3 what is described with a confirm is asked about, whoever owns the request', async t => {
  const form = (inner, more = '') => `<form aria-label="F" ${more} hx-handrail:confirm="Sure?">${inner}</form>`;
  const section = inner => `<section hx-handrail:confirm="Sure?">${inner}</section>`;
  const PAY = 'hx-post="/pay" hx-swap="none"';
  const go = { do: 'press', label: 'Go' };
  const cases = [
    // A link without an address is one of the form's buttons.
    [form(`<a role="button" ${PAY}>Go</a>`), go],
    [form(`<a ${PAY}>Go</a>`), go],
    [form(`<span role="button" ${PAY}>Go</span>`), go],
    // A button inside a link whose request htmx makes.
    [form(`<a href="/leave" ${PAY}><span role="button">Go</span></a>`), go],
    [form(`<a href="/leave" ${PAY}><button type="button">Go</button></a>`), go],
    // A control inside a button of the marked form.
    [`${form('', 'id="f"')}<button type="button" form="f" aria-label="B"><span role="button" ${PAY}>Go</span></button>`, go],
    // A button in a marked container, when the request belongs to something outside the container.
    [`<form ${PAY} hx-trigger="click">${section('<button type="button">Go</button>')}</form>`, go],
    [`<form ${PAY} hx-trigger="reset">${section('<button type="reset">Go</button>')}</form>`, go],
    [`${section('<label role="button" for="b">Go</label>')}<button type="button" id="b" aria-label="B" ${PAY}>b</button>`, go],
    [`${section('<label role="button" for="b">Go</label>')}<input type="checkbox" id="b" aria-label="B" ${PAY}>`, go],
    [`<details ${PAY} hx-trigger="toggle"><summary>${section('<span role="button">Go</span>')}</summary>x</details>`, go],
    // Half of a radio group.
    [`<fieldset><legend>Go</legend>${section('<input type="radio" name="r" value="a">')}<input type="radio" name="r" value="b" ${PAY}></fieldset>`, { do: 'set', label: 'Go', value: 'b' }]
  ];
  for (const [html, step] of cases) {
    const page = await open(t, html, { scripts: NO });
    const described = (await snapshot(page)).controls.find(one => one.label === 'Go' && one.do.includes(step.do));
    assert.equal(described.confirm, 'Sure?', html);
    assert.equal(codeOf(await act(page, step)), 'needs-person/not-done', html);
    await page.evaluate(() => htmx.handrail.use({ confirm: window.no }));
    assert.equal(codeOf(await act(page, step)), 'declined/not-done', html);
    assert.deepEqual([await page.evaluate(() => window.asked), await settled(page)], [['Sure?'], []], html);
  }
});

test('§10.3 … also when a script of the step clicks it, and a form\'s mark covers its links but still not its fields', async t => {
  const PAY = 'hx-post="/pay" hx-swap="none"';
  const clicked = async html => {
    const page = await open(t, `<button type="button" id="go">Go</button>${html}`, { scripts: { ...NO, ...ready('htmx.handrail.use({ confirm: window.no }); go.onclick = () => x.click();') }, routes: { '/leave': 'left' } });
    return [codeOf(await act(page, { do: 'press', label: 'Go' })), await page.evaluate(() => window.asked), await settled(page)];
  };
  assert.deepEqual(await clicked(`<form hx-handrail:confirm="Sure?"><a id="x" role="button" ${PAY}>X</a></form>`), ['declined/not-done', ['Sure?'], []]);
  // Nothing would ask about the request of this one, so the click is stopped.
  assert.deepEqual(await clicked(`<form id="f" hx-handrail:confirm="Sure?"></form><button type="button" form="f"><span id="x" role="button" ${PAY}>X</span></button>`), ['needs-person/not-done', [], []]);
  assert.deepEqual(await clicked(`<form hx-handrail:confirm="Sure?"><a id="x" href="/leave" ${PAY}>X</a></form>`), ['declined/not-done', ['Sure?'], []]);
  const section = inner => `<section hx-handrail:confirm="Sure?">${inner}</section>`;
  const asked = async (html, step, yes, options) => {
    const page = await open(t, html, { scripts: NO, ...options });
    await page.evaluate(is => htmx.handrail.use({ confirm: async about => (await window.no(about), is) }), yes);
    await act(page, step);
    return [await page.evaluate(() => window.asked), await settled(page)];
  };
  const go = { do: 'press', label: 'Go' };
  assert.deepEqual(await asked(`<form ${PAY} hx-trigger="change">${section('<label>Name <input name="n" hx-post="/check" hx-swap="none"></label>')}</form>`, { do: 'set', label: 'Name', value: 'x' }, false),
    [['Sure?'], ['POST /pay n=x']], 'a set makes only the field\'s own request');
  assert.deepEqual(await asked(`${section(`<button id="b" type="button" ${PAY}>Go</button>`)}<p hx-post="/other" hx-swap="none" hx-trigger="click from:#b"></p>`, go, false),
    [['Sure?'], []], 'the mark covers the button, so also what another element makes of the press, and after a no nothing more is asked');
  let count = 0;
  assert.deepEqual(await asked(`<form ${PAY} hx-trigger="click, more from:body">${section('<button type="button">Go</button>')}</form>`, go, true,
    { routes: { '/pay': () => ({ headers: count++ ? {} : { 'HX-Trigger': 'more' } }) } }), [['Sure?'], ['POST /pay', 'POST /pay']], 'and neither is a request that follows');
});

test('§10.3 a mark that a swap adds is read at the time', async t => {
  const page = await openAsking(t, '<div id="t"><button hx-post="/x">Go</button></div>');
  assertOk(await act(page, { do: 'press', label: 'Go' }));
  await page.evaluate(() => document.getElementById('t').setAttribute('hx-handrail:confirm', 'Now asks.'));
  await begin(page, { do: 'press', label: 'Go' });
  assert.equal((await question(page)).sentence, 'Now asks.');
  await answer(page, false);
  assert.equal(codeOf(await result(page)), 'declined/not-done');
});

test('§10.3 one approval covers one request: each of a step\'s requests is asked about, one at a time', async t => {
  const page = await openAsking(t, `<section hx-handrail:confirm="Sure?"><button id="a" hx-post="/a">Go</button><p hx-post="/b" hx-trigger="click from:#a"></p>
    <p hx-get="/c" hx-trigger="more from:body"></p></section>`, { routes: { '/a': { headers: { 'HX-Trigger': 'more' } } } });
  await begin(page, { do: 'press', label: 'Go' });
  assert.equal((await question(page)).request.path, '/a');
  await pause(page, 50);
  assert.equal(await page.evaluate(() => window.asked.length), 1, 'the second waits its turn');
  await answer(page, true);
  assert.equal((await question(page, 2)).request.path, '/b');
  await answer(page, false);
  const done = await result(page);
  assert.equal(await page.evaluate(() => window.asked.length), 2, 'after a no, the follow-up isn\'t asked about');
  assert.equal(codeOf(done), 'declined/unknown', 'one of the two got through');
  assert.deepEqual(await settled(page), ['POST /a']);
});

test('§9.4 a follow-up that is declined is a warning', async t => {
  const page = await openAsking(t, '<button hx-post="/a">Go</button><p hx-get="/c" hx-trigger="more from:body" hx-confirm="Load?"></p>',
    { routes: { '/a': { headers: { 'HX-Trigger': 'more' } } } });
  await begin(page, { do: 'press', label: 'Go' });
  await question(page);
  await answer(page, false);
  const done = await result(page);
  assertOk(done, ['POST /a 200']);
  assert.deepEqual(done.steps[0].warnings.map(({ code }) => code), ['follow-up-failed']);
  assert.match(done.steps[0].warnings[0].message, /declined/);
});

test('§10.3 after a decline the same step isn\'t asked again, until the person touches the page', async t => {
  const page = await openAsking(t, `<form aria-label="Pay" hx-post="/pay" hx-handrail:confirm="Pays."><label>Amount <input name="a" value="1"></label><button>Send</button></form>
    <button hx-post="/other" hx-handrail:confirm="Other.">Other</button>`);
  const send = { do: 'press', label: 'Send' };
  await begin(page, send);
  await question(page);
  await answer(page, false);
  await result(page);
  for (const step of [send, { do: 'submit', label: 'Pay' }, { do: 'submit', label: 'Send' }]) {
    assert.equal(codeOf(await act(page, step)), 'declined/not-done', JSON.stringify(step));
  }
  await page.evaluate(() => { // untrusted events don't count
    dispatchEvent(new PointerEvent('pointerdown'));
    dispatchEvent(new KeyboardEvent('keydown'));
    document.querySelector('button').click.call(document.body);
  });
  assert.equal(codeOf(await act(page, send)), 'declined/not-done');
  assert.equal(await page.evaluate(() => window.asked.length), 1);
  await begin(page, { do: 'press', label: 'Other' });
  assert.equal((await question(page, 2)).sentence, 'Other.', 'another step is asked about');
  await answer(page, true);
  await result(page);
  for (const touch of [() => page.mouse.click(1, 1), () => page.keyboard.press('Shift')]) {
    const count = await page.evaluate(() => window.asked.length);
    await touch();
    await begin(page, send);
    await question(page, count + 1);
    await answer(page, false);
    assert.equal(codeOf(await result(page)), 'declined/not-done');
  }
  assert.deepEqual(await settled(page), ['POST /other']);
});
