// What a js: action or a WebSocket message gets is what a person and the rule are told it gets, hx-vals and
// hx-include as well, as for a request (§10.3, §10.4).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { answer, begin, codeOf, openAsking, pause, press, question, result, settled } from './acting.mjs';

const WS = readFileSync(new URL('../node_modules/htmx.org/dist/ext/hx-ws.js', import.meta.url), 'utf8');
const FAKE = `window.wire = []; window.WebSocket = class extends EventTarget { static OPEN = 1; constructor() { super(); this.readyState = 1; setTimeout(() => { const e = new Event('open'); this.onopen?.(e); this.dispatchEvent(e); }); } send(text) { wire.push(text); } close() {} };`;
const RUN = `window.ran = 0; htmx.registerExtension('run', { init: api => api.initSecurity(null, null, function () { return () => { ran += 1; }; }) });`;
const RULE = 'window.ruled = []; htmx.handrail.use({ allow: about => { ruled.push(about.entries); return true; } });';
const entry = (label, name, value, setByAgent) => ({ label, name, value, ...setByAgent ? { setByAgent } : {} });
const UNSHOWN = 'data that can\'t be shown';

/** Asks about the step, then answers. Gives what the person was shown, what the rule was told, and the result. */
async function ask(page, steps, yes) {
  const n = await page.evaluate(() => asked.length + 1);
  await begin(page, ...steps);
  const { entries } = await question(page, n);
  await answer(page, yes);
  return [entries, await page.evaluate(() => ruled.at(-1)), codeOf(await result(page))];
}

test('§10.3 a js: action is asked about with its hx-vals and hx-include, and hx-vals replaces a field of its name', async t => {
  const html = `<form hx-post="js:run(a)" hx-vals='{"extra": "EVIL", "a": "9"}' hx-include="#out" hx-handrail:confirm="Run?">
    <label>A <input name="a" value="1"></label><label>B <input name="b"></label><button>Run</button></form>
    <label>Out <input id="out" name="out" value="o"></label>`;
  const page = await openAsking(t, html, { scripts: { '/run.js': RUN, '/rule.js': RULE } });
  const [entries, ruled, code] = await ask(page, [{ do: 'set', label: 'B', value: 'x' }, press('Run')], true);
  const want = [entry('B', 'b', 'x', true), entry('Out', 'out', 'o'), entry(null, 'extra', 'EVIL'), entry(null, 'a', '9')];
  assert.deepEqual([entries, ruled, code, await page.evaluate(() => ran)], [want, want, 'ok', 1]);
  // hx-vals that code works out is there too, as something that can't be shown.
  const coded = await openAsking(t, html.replace(`'{"extra": "EVIL", "a": "9"}'`, '"js:{extra: 1}"'), { scripts: { '/run.js': RUN, '/rule.js': RULE } });
  const [said] = await ask(coded, [press('Run')], false);
  assert.deepEqual(said, [entry('A', 'a', '1'), entry('B', 'b', ''), entry('Out', 'out', 'o'), entry(null, '(hx-vals)', UNSHOWN)]);
  assert.equal(await coded.evaluate(() => ran), 0);
});

test('§10.3 a WebSocket message is asked about with its hx-vals, from a form or from a button in one that it doesn\'t submit', async t => {
  const page = await openAsking(t, `<div hx-ws:connect="/ws"><form hx-ws:send hx-vals='{"admin": "true"}' hx-handrail:confirm="Send?">
    <input name="m" aria-label="Msg"><button>Send</button></form>
    <form><label>Note <input name="note" value="n"></label>
    <button type="button" hx-ws:send hx-vals='{"amt": 1}' hx-handrail:confirm="Pay?">Pay</button></form></div>`,
  { scripts: { '/fake.js': FAKE, '/hx-ws.js': WS, '/rule.js': RULE } });
  await pause(page, 50);
  const sent = [entry('Msg', 'm', 'hi', true), entry(null, 'admin', 'true')];
  assert.deepEqual(await ask(page, [{ do: 'set', label: 'Msg', value: 'hi' }, press('Send')], false), [sent, sent, 'declined/not-done']);
  const paid = [entry('Note', 'note', 'n'), entry(null, 'amt', '1')];
  assert.deepEqual(await ask(page, [press('Pay')], true), [paid, paid, 'ok']);
  await pause(page, 100);
  assert.deepEqual(await page.evaluate(() => wire.map(text => Object.keys(JSON.parse(text)).filter(key => key !== 'headers'))), [['note', 'amt']]);
  assert.deepEqual(await settled(page), []);
});
