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
    entry('A', 't', 'a'), entry('B', 't', 'b'), entry('Speed', 's', 'Slow (slow)'), entry('Send', 'go', '1'), entry('More', 'more', 'm'), entry(null, 'extra', 'v'), entry(null, 'copied', '4321')]);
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

const entry = (label, name, value, setByAgent) => ({ label, name, value, ...(setByAgent && { setByAgent }) });
const set = (label, value) => ({ do: 'set', label, value });
const LOGIN = encoding => `<form hx-post="/in" ${encoding} hx-swap="none" hx-handrail:confirm="Signs in."><label>User <input name="user" value="ann"></label>
  <label>Password <input type="password" name="pw"></label><label>Roles <select name="roles" multiple><option value="v">Viewer</option><option value="a">Admin</option></select></label><button>Go</button></form>`;
// A page script that sends the form as JSON, or as other text.
const AS_TEXT = how => ({ '/text.js': `window.ruled = []; htmx.handrail.use({ allow: given => { ruled.push(given.entries); return true; } });
  document.addEventListener('htmx:config:request', e => { const b = e.detail.ctx.request.body; e.detail.ctx.request.body = ${how}; });` });
const JSON_BODY = 'JSON.stringify({ user: b.get("user"), pw: b.get("pw"), roles: b.getAll("roles"), copy: { of: b.get("pw") }, n: 1 })';

test('§10.2, §10.3 a JSON body is shown key by key, also where htmx has cut it up, and other text hides a secret in it', async t => {
  const keys = [entry('User', 'user', 'ann'), entry('Password', 'pw', '[secret]', true), entry('Roles', 'roles', '["v","a"]', true),
    entry(null, 'copy', '[secret]'), entry(null, 'n', '1')];
  const whole = [entry(null, '(body)', '[secret]')];
  const cases = [['multipart', 'a&b=c+d%22e"f', JSON_BODY, keys], ['', 'p+w=1&2', JSON_BODY, keys],
    ['', 'a&b=c+d%22e"f', JSON_BODY, whole], ['multipart', 'pw-1', '"Bearer " + b.get("pw")', whole], ['', 'pw-1', '"Bearer " + b.get("pw")', whole],
    ['multipart', 'pw-1', '"Bearer none"', [entry(null, '(body)', 'Bearer none')]]];
  for (const [encoding, password, how, entries] of cases) {
    const page = await openAsking(t, LOGIN(encoding && 'hx-encoding="multipart/form-data"'), { scripts: AS_TEXT(how) });
    await begin(page, set('Password', password), set('Roles', ['Viewer', 'Admin']), { do: 'press', label: 'Go' });
    const asked = await question(page);
    assert.deepEqual([asked.entries, await page.evaluate(() => ruled.at(-1))], [entries, entries], `${encoding} ${password} ${how}`);
    await answer(page, false);
    await result(page);
  }
});

test('§10.2, §10.3 an entry shows its option\'s label, a radio button\'s too, but never a secret or hidden one\'s', async t => {
  const page = await openAsking(t, `<form hx-post="/s" hx-swap="none" hx-handrail:confirm="Saves."><label>A <select name="a"><option hx-handrail:secret value="" selected>VIP-9</option></select></label>
    <label>B <select name="b"><option hx-handrail:hidden value="x" selected>HID-1</option></select></label><label>C <select name="c" hx-handrail:secret><option value="" selected>VIP-8</option></select></label>
    <label>D <select name="d"><option value="k" selected>Kept</option></select></label><fieldset><legend>Plan</legend><label><input type="radio" name="p" value="p9" checked>Gold</label></fieldset><button>Save</button></form>`);
  await begin(page, { do: 'press', label: 'Save' });
  assert.deepEqual((await question(page)).entries, [entry('A', 'a', '[secret]'), entry('B', 'b', 'x'), entry('C', 'c', '[secret]'), entry('D', 'd', 'Kept (k)'), entry('Plan', 'p', 'Gold (p9)')]);
  await answer(page, false);
  await result(page);
});

test('§10.3 a multiple select and a hidden input of the same name: each value has its own label and mark', async t => {
  const page = await openAsking(t, `<input id="h" type="hidden" name="roles" value="viewer"><form hx-post="/save" hx-include="#h" hx-swap="none" hx-handrail:confirm="Saves.">
    <label>Roles <select name="roles" multiple><option value="viewer">Viewer</option><option value="admin">Admin</option></select></label><button>Save</button></form>`);
  await begin(page, set('Roles', ['viewer', 'admin']), { do: 'press', label: 'Save' });
  assert.deepEqual((await question(page)).entries, [entry('Roles', 'roles', 'Viewer (viewer)', true), entry('Roles', 'roles', 'Admin (admin)', true), entry(null, 'roles', 'viewer')]);
  await answer(page, false);
  await result(page);
});

test('§10.1 a person is shown the path of a hidden element\'s request, and the agent isn\'t', async t => {
  const page = await openAsking(t, '<button id="b" type="button">Go</button><div hx-handrail:hidden><p hx-post="/hid/x" hx-trigger="click from:#b" hx-swap="none" hx-handrail:confirm="Sends."></p></div>');
  await begin(page, { do: 'press', label: 'Go' });
  assert.deepEqual((await question(page)).request, { method: 'POST', path: '/hid/x' });
  await answer(page, true);
  const done = await result(page);
  assert.deepEqual([done.steps[0].requests[0].path, JSON.stringify(done).includes('/hid')], ['[secret]', false]);
});

test('§10.2 what a script adds as a field is shown, though a secret\'s value is in it', async t => {
  const page = await openAsking(t, '<input type="password" aria-label="Pin" value="5"><button hx-post="/pay" hx-swap="none" hx-handrail:confirm="Pays.">Pay</button>',
    { scripts: AS_TEXT('new URLSearchParams("amount=250")') });
  await begin(page, { do: 'press', label: 'Pay' });
  assert.deepEqual((await question(page)).entries, [entry(null, 'amount', '250')]);
  await answer(page, false);
  await result(page);
});

test('§10.2 a ticked secret checkbox hides whether it is ticked, not text that holds its value "on"', async t => {
  const page = await openAsking(t, '<label>Keep <input type="checkbox" name="keep" hx-handrail:secret checked></label><button hx-post="/pay" hx-swap="none" hx-handrail:confirm="Pays.">Pay</button>',
    { scripts: AS_TEXT('"Payment on account"') });
  await begin(page, { do: 'press', label: 'Pay' });
  // The form isn't multipart, so htmx has made the text a name.
  assert.deepEqual((await question(page)).entries, [entry(null, 'Payment on account', '')]);
  await answer(page, false);
  await result(page);
});
