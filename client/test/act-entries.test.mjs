// What the person and the rule are shown of a request, and what the agent isn't (§10.1, §10.2, §10.3).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sent, snapshot } from './helpers.mjs';
import { EVENTS, answer, assertOk, begin, openAsking, question, result } from './acting.mjs';

test('§10.3, §10.2 entries: labels, what the agent set, the query, and no secret', async t => {
  const page = await openAsking(t, `<form aria-label="Pay" hx-post="/pay?ref=7" hx-handrail:confirm="Pays." hx-include="#more" hx-vals='{"extra": "v"}'>
    <label>Amount <input name="amount" value="1"></label><input type="hidden" name="currency" value="EUR"><label>Code <input type="password" name="pin" value="4321"></label>
    <label><input type="checkbox" name="t" value="a" checked> A</label><label><input type="checkbox" name="t" value="b" checked> B</label>
    <fieldset><legend>Speed</legend><label><input type="radio" name="s" value="slow" checked> Slow</label></fieldset><button name="go" value="1">Send</button></form>
    <label>More <input id="more" name="more" value="m"></label>`, { scripts: { '/copy.js': `
      htmx.registerExtension('copy', { htmx_config_request: (el, { ctx }) => { ctx.request.body.append('copied', '4321'); } });` } });
  await begin(page, { do: 'set', label: 'Amount', value: '250' }, { do: 'set', label: 'Code', value: '9876' }, { do: 'press', label: 'Send' });
  const asked = await question(page);
  const entry = (label, name, value, setByAgent) => ({ label, name, value, ...(setByAgent && { setByAgent }) });
  assert.deepEqual(asked.entries, [entry(null, 'ref', '7'), entry('Amount', 'amount', '250', true), entry(null, 'currency', 'EUR'), entry('Code', 'pin', '[secret]', true),
    entry('A', 't', 'a'), entry('B', 't', 'b'), entry('Speed', 's', 'slow'), entry('Send', 'go', '1'), entry('More', 'more', 'm'), entry(null, 'extra', 'v'), entry(null, 'copied', '4321')]);
  await answer(page, true);
  const done = await result(page);
  assertOk(done);
  assert.ok(!JSON.stringify(done).includes('9876'));
  assert.match(sent()[0], /amount=250&currency=EUR&pin=9876&/);
});

test('§10.3 a secret that a script copied into another entry stays hidden from the handler', async t => {
  const page = await openAsking(t, '<form aria-label="F" hx-post="/x" hx-handrail:confirm="Sends."><input type="password" aria-label="Pin" name="pin" value="4321"><button>Send</button></form>',
    { scripts: { '/copy.js': `htmx.registerExtension('copy', { htmx_config_request: (el, { ctx }) => { ctx.request.body.append('copied', '4321'); } });` } });
  await begin(page, { do: 'press', label: 'Send' });
  assert.ok(!JSON.stringify(await question(page)).includes('4321'));
  await answer(page, false);
  await result(page);
});

test('§10.3 another origin is named, and §10.2 a path under a secret mark isn\'t', async t => {
  const page = await openAsking(t, `<button hx-post="https://other.example/pay" hx-handrail:confirm="Pays.">Send</button>
    <div hx-handrail:secret><button hx-post="/codes/ABC-123" hx-handrail:confirm="Uses the code." aria-label="Use"></button></div>`, { scripts: { '/events.js': EVENTS } });
  await begin(page, { do: 'press', label: 'Send' });
  assert.deepEqual((await question(page)).request, { method: 'POST', path: '/pay', origin: 'https://other.example' });
  await answer(page, false);
  await result(page);
  const ref = await page.evaluate(() => htmx.handrail.snapshot().controls.find(c => c.secret).ref);
  await begin(page, { do: 'press', ref });
  const { request, sentence } = await question(page, 2);
  assert.deepEqual([request, sentence], [{ method: 'POST', path: '[secret]' }, 'Uses the code.']);
  await answer(page, true);
  const done = await result(page);
  assertOk(done);
  assert.doesNotMatch(JSON.stringify([done, await snapshot(page), await page.evaluate(() => window.heard)]), /ABC|Uses the code/);
});

test('§10.1 the words of a hidden mark go to the person, not to the agent', async t => {
  const page = await openAsking(t, `<button id="b" type="button">Go</button><div hx-handrail:hidden><p hx-post="/x" hx-trigger="click from:#b" hx-handrail:confirm="Classified."></p></div>`);
  await begin(page, { do: 'press', label: 'Go' });
  assert.equal((await question(page)).sentence, 'Classified.');
  assert.ok(!JSON.stringify(await snapshot(page)).includes('Classified'));
  await answer(page, false);
  assert.ok(!JSON.stringify(await result(page)).includes('Classified'));
});
