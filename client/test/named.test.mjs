// Named tools (§14) through the page API: their definitions in `tools`, and `call`. Nothing is published here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, assertOk, codeOf, press, settled } from './acting.mjs';
import { open, requests } from './helpers.mjs';

const RULES = `window.seen = []; window.warned = [];
  console.warn = (...said) => { warned.push(said.join(' ')); };
  htmx.handrail.use({ allow: about => { seen.push(about); return true; }, confirm: () => true });`;
const scripts = { '/rules.js': RULES };

const INVITE = `<form hx-post="/invite" hx-handrail:tool="invite_member" hx-handrail:description="Invite someone by email." aria-label="Invite">
  <label>Email <input type="email" name="email" required maxlength="80"></label>
  <label>Role <select name="role"><option value="b">a</option><option value="a">b</option><option value="x" disabled>X</option></select></label>
  <label>Seats <input type="number" name="seats" min="1" max="9"></label>
  <label>Notify <input type="checkbox" name="notify"></label>
  <fieldset><legend>Teams</legend><label><input type="checkbox" name="team" value="web">Web</label><label><input type="checkbox" name="team" value="ops">Ops</label></fieldset>
  <input type="hidden" name="csrf" value="t"><label>Avatar <input type="file" name="avatar"></label>
  <label>Code <input type="password" name="code"></label><label>Plan <input name="plan" required disabled></label>
  <label>Note <input name="note" aria-description="Shown to them."></label><button>Invite</button></form>`;
const MEMBERS = `<table>${['Alex', 'Sam'].map((who, i) => `<tr id="m${i + 1}"><th scope="row">${who} Example</th><td>
  <button hx-delete="/members/${i + 1}" hx-target="closest tr" hx-swap="delete" hx-handrail:tool="remove_member"
    hx-handrail:description="Remove a member." hx-handrail:confirm="Removes ${who}.">Remove</button></td></tr>`).join('')}</table>`;
const REPORT = '<a href="/report" hx-get="/report" hx-target="#out" hx-handrail:tool="open_report" aria-description="Open the report.">Report</a><p id="out"></p>';

const tools = page => page.evaluate(() => htmx.handrail.tools.filter(({ name }) => !name.startsWith('handrail_')));
const call = (page, name, input) => page.evaluate(([tool, given]) => htmx.handrail.call(tool, given), [name, input]);

test('§14.1, §14.2, §14.3 definitions: values not labels, what is left out, and rows', async t => {
  const page = await open(t, INVITE + MEMBERS + REPORT, { scripts });
  const string = (description, more) => ({ type: 'string', ...more, description });
  assert.deepEqual(await tools(page), [{
    name: 'invite_member', description: 'Invite someone by email.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['email'], properties: {
      email: string('Email', { maxLength: 80 }),
      role: string('Role', { enum: ['b', 'a'], anyOf: [{ const: 'b', title: 'a' }, { const: 'a', title: 'b' }] }),
      seats: { type: 'number', minimum: 1, maximum: 9, description: 'Seats' },
      notify: { type: 'boolean', description: 'Notify' },
      team: { type: 'array', items: { type: 'string', enum: ['web', 'ops'], anyOf: [{ const: 'web', title: 'Web' }, { const: 'ops', title: 'Ops' }] }, description: 'Teams' },
      note: string('Note Shown to them.') } }
  }, {
    name: 'remove_member', description: 'Remove a member.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['row'], properties: {
      row: string('The name of the table row or list item, or the whole text of one of its cells.') } }
  }, { name: 'open_report', description: 'Open the report.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } }]);
  assert.deepEqual(await page.evaluate(() => warned), []);
});

test('§14.1 to §14.3 what isn\'t published, with one warning each that holds no page text', async t => {
  const tool = (name, more = '') => `hx-handrail:tool="${name}" hx-handrail:description="D" ${more}`;
  const page = await open(t, `<div ${tool('loose')}>x</div><button hx-post="/a" ${tool('handrail_x')}>A</button>
    <button hx-post="/b" hx-handrail:tool="nodesc">B</button><div hx-get="/l" hx-trigger="load" ${tool('loads')}></div>
    <form hx-post="/c" ${tool('needs_secret')}><label>SECRETWORD <input type="password" name="p" required></label><button>C</button></form>
    <form hx-post="/d" ${tool('needs_hidden')}><label hx-handrail:hidden>HIDDENWORD <input name="h" required></label><button>D</button></form>
    <form hx-post="/d2" ${tool('needs_file')}><label>File <input type="file" name="f" required></label><button>D2</button></form>
    <div hx-handrail:hidden><button hx-post="/e" ${tool('in_hidden')}>E</button></div><button hx-post="/f" hidden ${tool('unseen')}>F</button>
    <form hx-post="/g" ${tool('hidden_submit')}><button hx-handrail:hidden>G</button></form>
    <button hx-post="/h1" ${tool('twice')}>H1</button><button hx-post="/h2" ${tool('twice')}>H2</button>
    <ul><li>One <form hx-post="/i" ${tool('row_field')}><input name="row" aria-label="Row"><button>I</button></form></li></ul>
    <form hx-post="/j" ${tool('mixed')}><input name="k" aria-label="K1"><input name="k" type="checkbox" aria-label="K2"><button>J</button></form>
    <div hx-handrail:secret><button hx-post="/s" hx-handrail:tool="SECRETNAME">S</button></div>`, { scripts });
  for (const time of [1, 2]) assert.deepEqual(await tools(page), [], `time ${time}`);
  const warned = await page.evaluate(() => warned);
  assert.deepEqual(warned.map(text => text.replace(/^handrail: (the tool "[^"]*"|a tool) /, '')), [
    'is ignored: hx-handrail:tool goes on a form or an element with an htmx request attribute.',
    'isn\'t published: a name has 1 to 128 of A-Z a-z 0-9 _ - . and doesn\'t start with handrail_.',
    'isn\'t published: it has no hx-handrail:description or aria-description.',
    'isn\'t published: an agent can\'t press it.',
    'isn\'t published: it requires a field that an agent can\'t fill.', // the file; a hidden or secret field goes unsaid
    'isn\'t published: it is in a row and has a field named row.',
    'isn\'t published: fields that share a name must all be checkboxes.',
    'isn\'t published: it is secret.',
    'isn\'t published: elements that share a name must each be in a row, with the same description and fields.'
  ]);
  assert.ok(!/SECRET|HIDDEN/.test(warned.join(' ')), warned.join('\n'));
});

test('§14.2 a call sets by value, numbers as text and checkboxes by list, then submits; the rule is told the tool', async t => {
  const page = await open(t, INVITE, { scripts });
  const done = await call(page, 'invite_member', { email: 'sam@example.com', role: 'a', seats: 3, notify: true, team: ['ops'] });
  assertOk(done, ['POST /invite 204']);
  assert.deepEqual(done.steps.map(step => `${step.do} ${step.control.label}`),
    ['set Email', 'set Role', 'set Seats', 'set Notify', 'set Web', 'set Ops', 'submit Invite']);
  const body = new URLSearchParams(requests()[0].body);
  assert.deepEqual(['email', 'role', 'seats', 'notify', 'csrf'].map(key => body.get(key)), ['sam@example.com', 'a', '3', 'on', 't']);
  assert.deepEqual(body.getAll('team'), ['ops']);
  const seen = await page.evaluate(() => seen);
  assert.deepEqual(seen.map(about => `${about.via} ${about.tool} ${about.do}`).slice(0, 2), ['page invite_member set', 'page invite_member set']);
  assert.ok(seen.every(about => about.tool === 'invite_member'));
  assertOk(await act(page, { do: 'set', label: 'Role', value: 'a' }));
  assert.equal(await page.inputValue('select'), 'b', 'act matches the label first');
  assert.ok(!('tool' in (await page.evaluate(() => seen.at(-1)))));
});

test('§14.2 bad input is bad-call, never a throw, also for fields called __proto__ and constructor', async t => {
  const page = await open(t, `${INVITE}<form hx-post="/odd" hx-handrail:tool="odd" aria-description="Odd.">
    <input name="__proto__" aria-label="P"><input name="constructor" aria-label="C" required><button>Odd</button></form>`, { scripts });
  const tries = [null, 'x', [], {}, { email: 1 }, { email: 'a@b.c', role: 'x' }, { email: 'a@b.c', role: 'b', team: 'ops' },
    { email: 'a@b.c', seats: '3' }, { email: 'a@b.c', notify: 'yes' }, { email: 'a@b.c', team: ['dev'] }, { email: 'a@b.c', avatar: 'f' },
    { email: 'a@b.c', code: 'secret' }, { email: 'a@b.c', csrf: 'x' }, { email: 'a@b.c', seats: Infinity }];
  for (const input of tries) assert.equal(codeOf(await call(page, 'invite_member', input)), 'bad-call/not-done', JSON.stringify(input));
  const odd = await page.evaluate(async () => [
    await htmx.handrail.call('odd', JSON.parse('{"__proto__": "x"}')),
    await htmx.handrail.call('odd', JSON.parse('{"__proto__": "x", "constructor": "y"}')),
    await htmx.handrail.call('odd', JSON.parse('{"constructor": "y", "toString": "z"}'))
  ].map(({ ok, error }) => ok || error.code));
  assert.deepEqual(odd, ['bad-call', true, 'bad-call']);
  assert.deepEqual(await settled(page), ['POST /odd __proto__=x&constructor=y']);
});

test('§14.3 a row tool needs the exact row; a confirm still asks, and the rule is told the tool about each request', async t => {
  const page = await open(t, MEMBERS, { scripts: { ...scripts, '/no.js': 'htmx.handrail.use({ confirm: about => !about.sentence.includes("Alex") });' } });
  assert.equal(codeOf(await call(page, 'remove_member', {})), 'bad-call/not-done');
  assert.equal(codeOf(await call(page, 'remove_member', { row: 'Sam' })), 'not-found/not-done');
  assert.equal(codeOf(await call(page, 'remove_member', { row: 'Alex Example' })), 'declined/not-done');
  assertOk(await call(page, 'remove_member', { row: 'Sam Example' }), ['DELETE /members/2 204']);
  const asked = (await page.evaluate(() => seen)).filter(({ request }) => request);
  assert.deepEqual(asked.map(({ tool, request }) => `${tool} ${request.method} ${request.path}`), ['remove_member DELETE /members/1', 'remove_member DELETE /members/2']);
});

test('§14.2 the tool is worked out again at call time, and can\'t be reached through act', async t => {
  const page = await open(t, INVITE + MEMBERS, { scripts });
  await tools(page);
  await page.evaluate(() => {
    document.querySelector('[name="note"]').setAttribute('hx-handrail:secret', '');
    document.getElementById('m2').setAttribute('hx-handrail:hidden', '');
  });
  assert.equal(codeOf(await call(page, 'invite_member', { email: 'a@b.c', note: 'hi' })), 'bad-call/not-done');
  assert.equal(codeOf(await call(page, 'remove_member', { row: 'Sam Example' })), 'not-found/not-done');
  const gone = await page.evaluate(() => { document.getElementById('m1').hidden = true; return htmx.handrail.call('remove_member', { row: 'Alex Example' }); });
  const none = (await call(page, 'no_such_tool', {})).error;
  assert.deepEqual(gone.error, { ...none, message: none.message.replace('no_such_tool', 'remove_member') }, 'as if it never was');
  for (const input of [{ steps: [press('Invite')], tool: 'invite_member' }, { steps: [{ ...press('Invite'), tool: 'invite_member' }] }]) {
    assert.equal(codeOf(await page.evaluate(given => htmx.handrail.act(given), input)), 'bad-call/not-done');
    assert.equal(codeOf(await call(page, 'handrail_act', input)), 'bad-call/not-done');
  }
  assert.deepEqual(await settled(page), []);
});
