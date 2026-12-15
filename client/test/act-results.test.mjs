import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks, open, requests, sent, snapshot } from './helpers.mjs';
import { EVENTS, act, answer, assertOk, begin, codeOf, openAsking, press, question, result, settled } from './acting.mjs';

const short = ({ ref, ...rest }) => rest;

test('§7.3 the whole call\'s shape is checked before any step runs', async t => {
  const page = await open(t, '<button hx-post="/x">Go</button><label>Name <input></label>');
  const good = press('Go');
  const bad = [null, undefined, [], 'press Go', {}, { steps: [] }, { steps: good }, { steps: [good], via: 'page' }, { steps: Array(51).fill(good) }];
  const badSteps = [null, 'Go', [], {}, { do: 'press' }, { label: 'Go' }, { do: 'click', label: 'Go' }, { do: 'toString', label: 'Go' }, { ...good, label: 1 }, { ...good, row: 1 }, { ...good, section: 1 }, { ...good, kind: 1 },
    { do: 'press', ref: 'Go' }, { do: 'press', ref: 'h1-abcd', label: 'Go' }, { ...good, extra: 1 }, { ...good, value: 'x' }, { ...good, state: 'open' },
    { do: 'set', label: 'Name' }, { do: 'set', label: 'Name', value: 1 }, { do: 'set', label: 'Name', value: null }, { do: 'set', label: 'Name', value: ['a', 1] },
    { do: 'expect', label: 'Go', state: 'happy' }, { do: 'expect', label: 'Go', state: 'absent', value: 'x' }];
  for (const input of bad) {
    const { ok, steps, error } = await page.evaluate(given => htmx.handrail.act(given), input);
    assert.deepEqual([ok, steps, error.code, error.outcome], [false, [], 'bad-call', 'not-done'], JSON.stringify(input)?.slice(0, 80));
  }
  for (const step of badSteps) {
    const { error, steps } = await act(page, good, good, step);
    assert.deepEqual([error.code, error.step, steps.length], ['bad-call', 3, 0], JSON.stringify(step));
  }
  assert.deepEqual(await settled(page), []);
  // What a page's script could pass, and JSON can't.
  for (const script of ['{ steps: [{ do: "press", label: "Go", then() {} }] }', '{ get steps() { throw new Error("no"); } }', 'new Proxy({}, {})']) {
    assert.equal((await page.evaluate(`htmx.handrail.act(${script})`)).error.code, 'bad-call', script);
  }
  assert.equal((await page.evaluate(() => htmx.handrail.act({ steps: [{ do: 'press', label: 'Go' }] }, { signal: {} }))).error.code, 'bad-call');
  assert.deepEqual(await settled(page), []);
});

test('§4.5 call runs the tools by name; a signal that is already aborted runs nothing', async t => {
  const page = await open(t, '<button hx-post="/x">Go</button>');
  const call = (name, input) => page.evaluate(([n, i]) => htmx.handrail.call(n, i), [name, input]);
  assert.equal((await call('handrail_snapshot', {})).controls[0].label, 'Go');
  assert.equal((await call('handrail_query', { text: 'Go' })).controls.length, 1);
  for (const name of ['handrail_delete', 'toString', '__proto__', undefined]) assert.equal((await call(name, {})).error.code, 'bad-call');
  const early = await page.evaluate(() => htmx.handrail.call('handrail_act', { steps: [{ do: 'press', label: 'Go' }] }, { signal: AbortSignal.abort() }));
  assert.equal(codeOf(early), 'aborted/not-done');
  assert.deepEqual(await settled(page), []);
  assertOk(await call('handrail_act', { steps: [press('Go')] }));
});

test('§11.1 a step\'s entry is short, and the steps before a failure stay', async t => {
  const page = await open(t, '<table><tr><td>Ada</td><td><button hx-post="/x?q=1" hx-vals=\'{"token": "t-123"}\' hx-swap="none">Go</button></td></tr></table><button disabled>Off</button>');
  const done = await act(page, press('Go'), press('Off'), press('Go'));
  assert.deepEqual(done.steps.map(({ control, ...rest }) => ({ ...rest, control: short(control) })),
    [{ step: 1, do: 'press', requests: [{ method: 'POST', path: '/x', status: 204 }], control: { kind: 'button', label: 'Go', row: 'Ada' } }]);
  assert.deepEqual([done.ok, done.error.step, done.error.code, done.error.outcome], [false, 2, 'disabled', 'not-done']);
  assert.match(done.error.message, /"Off"/);
  assert.equal(sent().length, 1);
  assert.ok(!JSON.stringify(done).includes('t-123'));
});

test('§11.1 appeared, gone, values, messages and url', async t => {
  const page = await open(t, `<h1>Page</h1><p role="status" id="m"></p><form aria-label="F" hx-post="/x" hx-target="#list"><label>Name <input name="n" maxlength="20"></label><label>Code <input name="c" type="password" value="hunter2"></label><button>Save</button></form>
    <label>Elsewhere <input value="other"></label><div id="list"><button>Old</button></div>`, { path: '/app?token=abc',
    routes: { '/x': '<button>New</button><p id="m" role="status" hx-swap-oob="true">Saved</p>' } });
  const done = await act(page, { do: 'set', label: 'Name', value: 'Ada' }, press('Save'));
  assertOk(done);
  assert.deepEqual([done.appeared.map(one => one.label), done.gone.map(short)], [['New'], [{ kind: 'button', label: 'Old', section: 'Page' }]]);
  assert.ok(!('ref' in done.gone[0]));
  assert.deepEqual(done.values.map(({ label, value }) => [label, value]), [['Name', 'Ada'], ['Code', '[secret]']]);
  assert.equal(JSON.stringify(done.messages).includes('Saved'), true);
  assert.match(done.url, /^http:\/\/127\.0\.0\.1:\d+\/app$/);
  assert.ok(!JSON.stringify(done).includes('hunter2') && !JSON.stringify(done).includes('abc'));
  const values = async step => (await act(page, step)).values.map(({ label, value }) => [label, value]);
  assert.deepEqual(await values({ do: 'set', label: 'Elsewhere', value: 'x' }), [['Elsewhere', 'x']], 'a field in no form, when this call set it');
  assert.deepEqual(await values({ do: 'expect', label: 'Elsewhere' }), []);
});

test('§11.1 more than 20 new controls are counted', async t => {
  const page = await open(t, '<button hx-get="/x" hx-target="#list">Go</button><div id="list"></div>',
    { routes: { '/x': Array.from({ length: 23 }, (_, i) => `<button>B${i}</button>`).join('') } });
  const done = await act(page, press('Go'));
  assert.deepEqual([done.appeared.length, done.appearedMore], [20, 3]);
});

test('§11.1, §15.2 the server\'s own result', async t => {
  const cases = [['{"code": "saved", "message": "Caf\\u00e9 saved."}', true], ['not json', false], ['[1]', false], ['"text"', false], ['null', false],
    [JSON.stringify({ message: 'x'.repeat(2100) }), false], ['{"message": "Café"}', false]];
  for (const [header, isRead] of cases) {
    const page = await open(t, '<button hx-post="/x" hx-swap="none">Go</button>', { routes: { '/x': { headers: { 'HX-Handrail-Result': header } } } });
    const done = await act(page, press('Go'));
    assertOk(done);
    assert.deepEqual(done.steps[0].requests[0].result, isRead ? { code: 'saved', message: 'Café saved.' } : undefined, header.slice(0, 30));
  }
  const page = await open(t, '<button hx-post="/x">Go</button>', { allow: /403/, routes: { '/x': { status: 403, headers: { 'HX-Reswap': 'none', 'HX-Handrail-Result': '{"code": "person-only", "message": "Ask a person."}' } } } });
  const { error, steps } = await act(page, press('Go'));
  assert.deepEqual([error.code, error.outcome, steps[0].requests[0].result], ['http', 'not-done', { code: 'person-only', message: 'Ask a person.' }]);
});

test('§10.2, §4.6 no secret in a result, an error, an event or a question', async t => {
  const secrets = ['hunter2', 'old-pass', 'PIN-77', 'sk-live', 'row-secret'];
  const page = await openAsking(t, `<form aria-label="Login" hx-post="/x/sk-live" hx-swap="none" hx-vals='{"k": "PIN-77"}' hx-handrail:secret hx-confirm="Send hunter2 with PIN-77?">
      <label>Password <input name="p" type="password" value="old-pass" pattern="[a-z0-9\\-]+" required></label><button>Log in</button></form>
    <label>Card <input id="c" name="c" autocomplete="cc-number" hx-post="/card" hx-trigger="change"></label>`,
  { allow: /500/, scripts: { '/events.js': EVENTS }, routes: { '/x/sk-live': { status: 500 } } });
  const results = [];
  // Labels in a secret region are secret too, so the form's controls are named by ref.
  const [form, field, button] = (await snapshot(page)).controls.map(({ ref }) => ref);
  await begin(page, { do: 'set', ref: field, value: 'hunter2' }, { do: 'press', ref: button });
  const about = await question(page);
  await answer(page, true);
  results.push(await result(page));
  assert.equal(codeOf(results[0]), 'http/unknown');
  results.push(await act(page, { do: 'set', ref: field, value: '!! hunter2' }, { do: 'submit', ref: form }));
  results.push(await act(page, { do: 'set', label: 'Card', value: 'PIN-77' }));
  results.push(await act(page, { do: 'set', ref: field, value: ['hunter2'] }));
  results.push(await act(page, { do: 'expect', ref: field, value: 'hunter2' }));
  assert.deepEqual(results.slice(1).map(codeOf), ['invalid/not-done', 'ok', 'bad-call/not-done', 'unsupported/not-done']);
  const { sentence, ...withoutWords } = about; // the person reads the page's own sentence (§10.1)
  const told = JSON.stringify([results, withoutWords, await page.evaluate(() => window.heard)]);
  for (const secret of secrets) assert.ok(!told.includes(secret), `${secret} in ${told}`);
  assert.match(told, /\[secret\]/);
});

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
test('§12 the header is on every linked request, whatever its method, and on none of a person\'s', async t => {
  const page = await open(t, `${METHODS.map(name => `<button id="${name}" hx-${name}="/${name}" hx-swap="none">${name}</button>`).join('')}
    <div hx-boost:inherited="true"><a id="link" href="/boosted" hx-swap="none">Link</a><form id="form" action="/form" method="post" hx-swap="none"><button id="send">Send</button></form></div>`, { config: '{"history": false}' });
  for (const name of METHODS) assertOk(await act(page, press(name)));
  assertOk(await act(page, { do: 'follow', label: 'Link' }));
  assertOk(await act(page, press('Send')));
  assert.equal(requests().length, 7);
  assert.deepEqual(marks(), Array(7).fill('agent'));
  for (const id of [...METHODS, 'link', 'send']) await page.locator(`#${id}`).click();
  await settled(page);
  assert.deepEqual(marks(), [...Array(7).fill('agent'), ...Array(8).fill(null)]);
});

test('§12 an element\'s own header, in any case, is replaced for an agent and removed for a person', async t => {
  for (const name of ['HX-Handrail', 'hx-handrail', 'Hx-HANDRAIL']) {
    const page = await open(t, `<button id="b" hx-post="/x" hx-headers='{"${name}": "agent, trusted", "X-Other": "kept"}' hx-swap="none">Go</button>`);
    assertOk(await act(page, press('Go')));
    await page.locator('#b').click();
    await settled(page);
    assert.deepEqual(marks().slice(0, 2), ['agent', null], name);
    assert.deepEqual(requests().slice(0, 2).map(({ headers }) => headers['x-other']), ['kept', 'kept']);
  }
});

test('§12 a queued request and a person\'s next one keep their own marks', async t => {
  const page = await open(t, '<form id="f" hx-post="/x" hx-swap="none" hx-trigger="click from:#a, click from:#b"></form><button id="a">A</button><button id="b">B</button>',
    { routes: { '/x': async () => { await new Promise(done => setTimeout(done, 60)); return ''; } } });
  await page.evaluate(() => { document.getElementById('a').click(); window.call = htmx.handrail.act({ steps: [{ do: 'press', label: 'B' }] }); });
  assertOk(await page.evaluate(() => window.call));
  await page.locator('#a').click();
  await settled(page);
  assert.deepEqual(marks().slice(0, 3), [null, 'agent', null]);
});
