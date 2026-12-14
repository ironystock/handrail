import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks, open, sent, snapshot, without } from './helpers.mjs';
import { act, answer, assertOk, begin, cancel, codeOf, openAsking, pause, question, result, settled } from './acting.mjs';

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
  assert.equal((await question(page, 3)).request.path, '/c', 'a follow-up is asked about too');
  await answer(page, false);
  const done = await result(page);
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
