// Named tools (§14.1, §14.2) and what an agent may not learn (§10.1, §10.2): nothing hidden or secret reaches a tool's
// definition, a warning, or whether a call succeeds. Also what htmx and the browser would refuse anyway.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, codeOf, settled } from './acting.mjs';
import { controls, open } from './helpers.mjs';

const WARN = 'window.warned = []; console.warn = (...said) => { warned.push(said.join(" ")); };';
const scripts = { '/warn.js': WARN, '/rules.js': 'htmx.handrail.use({ allow: () => true, confirm: () => true });' };
const tools = page => page.evaluate(() => htmx.handrail.tools.filter(({ name }) => !name.startsWith('handrail_')));
const call = (page, name, input) => page.evaluate(([tool, given]) => htmx.handrail.call(tool, given), [name, input]);
const warned = page => page.evaluate(() => warned);
const tool = (name, description = 'D') => `hx-handrail:tool="${name}" hx-handrail:description="${description}"`;

test('§10.2 a tool in a secret region or of a secret form isn\'t published, and its warning names no tool', async t => {
  const page = await open(t, `<div hx-handrail:secret><button hx-post="/x" ${tool('SECRETNAME', 'Key SECRETWORD')}>Run</button>
      <button hx-post="/a" ${tool('SECRETDUP', 'A')}>A</button><button hx-post="/b" ${tool('SECRETDUP', 'B')}>B</button></div>
    <form id="sf" hx-post="/s" hx-handrail:secret><input name="q" aria-label="Q"></form>
    <button type="submit" form="sf" hx-post="/t" ${tool('SECRETOWNED')}>Owned</button>
    <button hx-post="/u" ${tool('open_one', 'Open.')}>Open</button>`, { scripts });
  assert.deepEqual((await tools(page)).map(({ name }) => name), ['open_one']);
  const said = await warned(page);
  assert.equal(said.length, 4);
  assert.ok(said.every(text => text === 'handrail: a tool isn\'t published: it is secret.'), said.join('\n'));
  assert.equal(codeOf(await call(page, 'SECRETNAME', {})), codeOf(await call(page, 'no_such_tool', {})));
  assert.deepEqual(await settled(page), []);
});

test('§10.1 a hidden radio button doesn\'t block its group; the group stays required, with only what can be seen', async t => {
  const form = required => `<form hx-post="/go" ${tool('pick')}><fieldset><legend>Tier</legend>
    <label><input type="radio" name="t" value="a">A</label><input type="radio" name="t" value="b" hx-handrail:hidden ${required}>
    </fieldset><button>Go</button></form>`;
  const page = await open(t, form('required'), { scripts });
  const [pick] = await tools(page);
  assert.deepEqual(pick.inputSchema.properties.t.enum, ['a']);
  assert.deepEqual(pick.inputSchema.required, ['t'], 'the browser requires a choice, so a call without one would tell');
  assert.equal(codeOf(await call(page, 'pick', {})), 'bad-call/not-done');
  assert.equal(codeOf(await call(page, 'pick', { t: 'a' })), 'ok');
  assert.deepEqual(await settled(page), ['POST /go t=a']);
  assert.deepEqual(await warned(page), []);
});

test('§10.1, §10.2 a required hidden or secret field blocks the tool silently, named or not, empty or filled', async t => {
  for (const field of ['type="password"', 'hx-handrail:hidden', 'type="password" name="p"', 'name="h" hx-handrail:hidden']) {
    for (const value of ['', 'SECRETWORD']) {
      const page = await open(t, `<form hx-post="/go" ${tool('send')}><input ${field} required value="${value}">
        <input name="msg" aria-label="Msg"><button>Send</button></form>`, { scripts });
      assert.deepEqual(await tools(page), [], `${field} ${value}`);
      assert.equal(codeOf(await call(page, 'send', { msg: 'hi' })), codeOf(await call(page, 'no_such_tool', {})));
      assert.deepEqual([await warned(page), await settled(page)], [[], []], `${field} ${value}`);
    }
  }
});

test('§10.1, §10.2 options under a hidden ancestor are left out, and an option once secret stays secret', async t => {
  const page = await open(t, `<form hx-post="/go" ${tool('pick')}><select name="s" aria-label="S">
      <optgroup hidden><option value="hid">Hid</option></optgroup><option id="vip" value="vip" hx-handrail:secret>VIP</option>
      <option value="pub">Pub</option></select><button>Go</button></form>`, { scripts });
  const enumOf = async () => (await tools(page))[0].inputSchema.properties.s.enum;
  assert.deepEqual(await enumOf(), ['pub']);
  assert.deepEqual((await controls(page)).find(({ label }) => label === 'S').options.map(({ label }) => label), [null, 'Pub']);
  await page.evaluate(() => document.getElementById('vip').removeAttribute('hx-handrail:secret'));
  assert.deepEqual(await enumOf(), ['pub']);
  for (const value of ['hid', 'vip']) assert.equal(codeOf(await call(page, 'pick', { s: value })), 'bad-call/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§14.1, §14.2 inert, disabled and read-only fields, and a tool that htmx ignores', async t => {
  const page = await open(t, `<form hx-post="/in" ${tool('in_form')}><div inert><input name="c" required aria-label="C"></div><button>In</button></form>
    <form hx-post="/off" ${tool('off_form')}><div inert><input name="c" aria-label="C"></div>
      <input name="d" required disabled aria-label="D"><input name="r" required readonly value="x" aria-label="R">
      <input name="a" aria-disabled="true" aria-label="A"><input name="o" aria-readonly="true" aria-label="O"><button>Off</button></form>
    <div hx-ignore><button hx-post="/x" ${tool('ignored')}>Ignored</button></div>
    <form ${tool('plain')}><button>Plain</button></form>
    <math><form ${tool('in_math')}>Math</form></math>`, { scripts });
  assert.deepEqual((await tools(page)).map(({ name, inputSchema }) => [name, Object.keys(inputSchema.properties)]), [['off_form', []], ['plain', []]]);
  assert.deepEqual(await warned(page), ['handrail: the tool "in_form" isn\'t published: it requires a field that an agent can\'t fill.']);
  for (const label of ['A', 'O']) assert.equal(codeOf(await act(page, { do: 'set', label, value: 'v' })), 'disabled/not-done', 'set refuses it too');
  assert.equal(codeOf(await call(page, 'off_form', {})), 'ok');
  assert.deepEqual(await settled(page), ['POST /off c=&r=x&a=&o=']);
});

test('§14.1 a look before htmx has started says nothing, and the tool is there once htmx has initialized it', async t => {
  const early = 'window.early = htmx.handrail.tools.filter(({ name }) => !name.startsWith("handrail_")).length;';
  const page = await open(t, `<button hx-post="/x" ${tool('early')}>Go</button><script src="/early.js"></script>`,
    { scripts, routes: { '/early.js': { type: 'text/javascript', body: `${WARN} ${early}` } } });
  assert.deepEqual([await page.evaluate(() => early), (await tools(page)).map(({ name }) => name), await warned(page)], [0, ['early'], []]);
});
