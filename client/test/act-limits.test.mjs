// What a caller can give, what a person is shown, and what can't be held: messages over a WebSocket (§7.3, §9.3, §10.3, §10.5).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { control, marks, open, query } from './helpers.mjs';
import { act, answer, assertOk, begin, codeOf, gate, openAsking, pause, question, ready, result, settled } from './acting.mjs';

const press = (label, more) => ({ do: 'press', label, ...more });
const LONG = 'a'.repeat(1001);

test('§7.3 an over-long name or text is a bad-call, and an over-long value is invalid, before any step runs', async t => {
  const page = await open(t, '<button hx-post="/x">Go</button><input aria-label="N">');
  for (const step of [press(LONG), press('Go', { row: LONG }), { do: 'expect', label: 'N', value: LONG }]) {
    assert.equal(codeOf(await act(page, press('Go'), step)), 'bad-call/not-done');
  }
  const set = length => ({ do: 'set', label: 'N', value: 'a'.repeat(length) });
  const { error } = await act(page, press('Go'), set(10001));
  assert.deepEqual([error.code, error.step, await settled(page)], ['invalid', 2, []]);
  assertOk(await act(page, set(10000), { do: 'expect', label: 'N', state: 'filled' }));
  assert.equal((await query(page, { text: LONG })).error.code, 'bad-call');
});

test('§7.3 input that throws when it is read is a bad-call, never an exception', async t => {
  const page = await open(t, '<button hx-post="/x">Go</button>');
  const hostile = ['{ get text() { throw new Error("no"); } }', 'new Proxy({}, { ownKeys() { throw new Error("no"); } })', '{ text: { toString() { throw new Error("no"); } } }'];
  const GOOD = '{ steps: [{ do: "press", label: "Go" }] }';
  const ways = [...hostile.flatMap(one => [`query(${one})`, `act(${one})`, `call("handrail_query", ${one})`, `call("handrail_act", ${one})`, `call(${one}, {})`]),
    `act(${GOOD}, { get signal() { throw new Error("no"); } })`, `act(${GOOD}, { signal: new Proxy(new AbortController().signal, {}) })`];
  for (const way of ways) {
    assert.equal(await page.evaluate(`(async () => (await htmx.handrail.${way}).error.code)()`), 'bad-call', way);
  }
  assert.deepEqual(await settled(page), []);
});

test('§10.5 a page that is slow gets a turn between steps, and the 21st waiting call is busy', async t => {
  const page = await open(t, '<button>Go</button>', { scripts: { '/slow.js': `window.turns = 0; document.addEventListener('htmx:handrail:before:step', () => {
    const end = performance.now() + 30; while (performance.now() < end); setTimeout(() => { turns += 1; }); });` } });
  const turns = await page.evaluate(async steps => { await htmx.handrail.act({ steps }); return turns; }, Array(8).fill(press('Go')));
  assert.ok(turns >= 3, `${turns} turns`);
  const codes = await page.evaluate(async step => {
    const all = await Promise.all(Array.from({ length: 22 }, () => htmx.handrail.act({ steps: [step] })));
    return all.map(({ error }) => error?.code ?? 'ok');
  }, press('Go'));
  assert.deepEqual([codes.filter(code => code === 'ok').length, codes[21]], [21, 'busy']);
});

test('§10.3 a question shows all there is: quoted rows, no unseen characters, a select\'s words and value, only labels of what is sent', async t => {
  const page = await openAsking(t, `<table><tr><th scope="row">Sam? Yes. Pay "Bob\u200b\u202e</th><td><form hx-post="/pay" hx-swap="none" hx-handrail:confirm><input name="to" aria-label="Safe\u00ad" value="2" disabled>
    <input type="checkbox" name="to" aria-label="Also" value="Mallory"><select name="to" aria-label="Payee"><option>Sam</option><option value="2" selected>Mallory</option></select>
    <textarea name="note" aria-label="No\u3164te">a\u2066b\nc</textarea><button>Pay</button></form></td></tr></table>`);
  await begin(page, press('Pay'));
  const { sentence, entries } = await question(page);
  assert.equal(sentence, 'Press "Pay" for "Sam? Yes. Pay \'Bob"?');
  assert.deepEqual(entries, [{ label: 'Payee', name: 'to', value: 'Mallory (2)' }, { label: 'Note', name: 'note', value: 'ab\nc' }]);
  await answer(page, false);
  await result(page);
});

test('§10.3 a js: action is described as code, and §10.2 a secret request\'s other site is named without its path', async t => {
  const page = await openAsking(t, `<button hx-post="js:window.ran = 1" hx-handrail:confirm="Go on?">Run</button>
    <form action="https://other.example/codes/ABC?k=ABC" method="post" hx-handrail:secret hx-handrail:confirm="Send it?" aria-label="F"><button aria-label="Send">Send</button></form>`);
  await begin(page, press('Run'));
  const asked = await question(page);
  assert.deepEqual([asked.sentence, asked.request], ['Go on? This runs code on the page.', undefined]);
  await answer(page, false);
  await result(page);
  await begin(page, { do: 'press', ref: (await page.evaluate(() => htmx.handrail.snapshot().controls.at(-1))).ref });
  assert.deepEqual((await question(page, 2)).request, { method: 'POST', path: '[secret]', origin: 'https://other.example' });
  await answer(page, false);
  await result(page);
});

test('§9.3 no-request also when only the description shows one; §9.4 http names only what there is to read', async t => {
  const page = await open(t, '<button hx-post="/x" id="b">Go</button><button hx-post="/bad" hx-swap="none">Bad</button><button hx-post="/worse" hx-target="#m">Worse</button><input hx-get="/x" hx-trigger="keyup" aria-label="Key"><p id="m" role="alert"></p>',
    { allow: /422/, scripts: ready('b.addEventListener("click", e => e.stopImmediatePropagation(), true);'), routes: { '/bad': { status: 422, body: '' }, '/worse': { status: 422, body: 'Too much' } } });
  assert.deepEqual((await act(page, press('Go'))).steps[0].warnings.map(({ code }) => code), ['no-request']);
  assert.deepEqual((await act(page, { do: 'set', label: 'Key', value: 'a' })).steps[0].warnings?.map(({ code }) => code), ['no-request']);
  assert.doesNotMatch((await act(page, press('Bad'))).error.message, /Read the/);
  const { error, messages } = await act(page, press('Worse'));
  assert.deepEqual(messages, ['Too much']);
  assert.match(error.message, /Read the messages\./);
});

test('§9.1, §12 a checkbox, radio button or select that a person changes in the follow-up window is theirs', async t => {
  const slow = gate();
  const page = await open(t, `<button hx-post="/x" hx-target="#o">Go</button><p id="o"></p><input type="checkbox" id="c" hx-post="/c" hx-swap="none" aria-label="C">
    <input type="radio" id="r" name="r" hx-post="/r" hx-swap="none" aria-label="R"><select id="s" hx-post="/s" hx-swap="none" aria-label="S"><option>a</option><option>b</option></select>`,
  { routes: { '/x': { body: slow.opened.then(() => 'x') } } });
  await begin(page, press('Go'));
  await pause(page, 80);
  await page.click('#c');
  await page.click('#r');
  await page.locator('#s').press('b');
  await pause(page, 50);
  slow.open();
  assertOk(await result(page));
  assert.equal((await settled(page)).length, 4);
  assert.deepEqual(marks().slice(0, 4), ['agent', null, null, null]);
});

const WS = readFileSync(new URL('../node_modules/htmx.org/dist/ext/hx-ws.js', import.meta.url), 'utf8');
const FAKE = `window.wire = []; window.WebSocket = class extends EventTarget { static OPEN = 1; constructor() { super(); this.readyState = 1; setTimeout(() => { const e = new Event('open'); this.onopen?.(e); this.dispatchEvent(e); }); } send(text) { wire.push(text); } close() {} };`;

test('§10.3 hx-ws:send has no request, is asked about before dispatch, and can\'t be set off unasked', async t => {
  const page = await openAsking(t, `<div hx-ws:connect="/ws"><form hx-ws:send hx-handrail:confirm="Say it?"><input name="m" aria-label="M" value="hi"><button id="s">Say</button></form></div><button type="button" id="go">Go</button>`,
    { scripts: { '/fake.js': FAKE, '/hx-ws.js': WS, ...ready('go.onclick = () => s.form.requestSubmit();') } });
  await pause(page, 50);
  assert.equal((await control(page, 'Say')).request, undefined);
  const said = () => page.evaluate(() => window.wire.length);
  await begin(page, press('Say'));
  const { sentence, entries } = await question(page);
  assert.deepEqual([sentence, entries, await said()], ['Say it?', [{ label: 'M', name: 'm', value: 'hi' }], 0]);
  await answer(page, true);
  assertOk(await result(page));
  await pause(page, 50);
  assert.equal(await said(), 1);
  assert.equal(codeOf(await act(page, press('Go'))), 'needs-person/not-done');
  await pause(page, 50);
  assert.equal(await said(), 1);
  await page.click('#s');
  await pause(page, 50);
  assert.equal(await said(), 2, 'a person\'s goes out');
});
