// Named tools (§14.2): a schema says only what a call can do, and a call does only what the schema says.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, codeOf, settled } from './acting.mjs';
import { open } from './helpers.mjs';

const WARN = 'window.warned = []; console.warn = (...said) => { warned.push(said.join(" ")); };';
const scripts = { '/warn.js': WARN, '/rules.js': 'htmx.handrail.use({ allow: () => true, confirm: () => true });' };
const tools = page => page.evaluate(() => htmx.handrail.tools.filter(({ name }) => !name.startsWith('handrail_')));
const call = (page, name, input) => page.evaluate(([tool, given]) => htmx.handrail.call(tool, given), [name, input]);
const tool = (name, description = 'D') => `hx-handrail:tool="${name}" hx-handrail:description="${description}"`;
const box = (name, text, value) => `<label><input type="checkbox" name="${name}" ${value ? `value="${value}"` : ''}>${text}</label>`;

test('§14.2 checkboxes that share a name and a value aren\'t published, because one value would tick them all', async t => {
  const page = await open(t, `<form hx-post="/agree" ${tool('agree')}>${box('opt', 'TERMSTEXT')}${box('opt', 'CHARGETEXT')}<button>Save</button></form>
    <form hx-post="/same" ${tool('same')}>${box('opt', 'A', 'x')}${box('opt', 'B', 'x')}<button>Save</button></form>
    <form hx-post="/own" ${tool('own')}>${box('opt', 'A', 'x')}${box('opt', 'B', 'y')}<button>Save</button></form>`, { scripts });
  assert.deepEqual((await tools(page)).map(({ name }) => name), ['own']);
  const said = await page.evaluate(() => warned);
  assert.deepEqual(said, ['agree', 'same'].map(name =>
    `handrail: the tool "${name}" isn't published: checkboxes that share a name must each have a value of their own.`));
  assert.equal(codeOf(await call(page, 'agree', { opt: ['on'] })), codeOf(await call(page, 'no_such_tool', {})));
  assert.equal(codeOf(await call(page, 'own', { opt: ['y'] })), 'ok');
  assert.deepEqual(await settled(page), ['POST /own opt=y']);
});

test('§14.2 a disabled option that shares a value with an enabled one doesn\'t make that value ambiguous', async t => {
  const page = await open(t, `<form hx-post="/plan" ${tool('set_plan')}>
    <label>Plan <select name="plan"><option value="pro" disabled>Old</option><option value="pro">New</option></select></label>
    <fieldset><legend>Size</legend><label><input type="radio" name="size" value="m" disabled>Old M</label>
      <label><input type="radio" name="size" value="m">M</label></fieldset>
    <label>Kind <select name="kind"><option value="k1">Same</option><option value="k2" disabled>Same</option></select></label>
    <button>Save</button></form>`, { scripts });
  const { properties } = (await tools(page))[0].inputSchema;
  assert.deepEqual([properties.plan.enum, properties.size.enum], [['pro'], ['m']]);
  assert.equal(codeOf(await call(page, 'set_plan', { plan: 'pro', size: 'm' })), 'ok');
  assert.deepEqual(await page.evaluate(() => [document.querySelector('select').selectedIndex, document.querySelectorAll('[name=size]')[1].checked]), [1, true]);
  assert.equal(codeOf(await act(page, { do: 'set', label: 'Kind', value: 'Same' })), 'invalid/not-done', 'act matches labels as before');
  assert.deepEqual(await settled(page), ['POST /plan plan=pro&size=m&kind=k1']);
});

test('§14.2 descriptions without "null", a choice with nothing to choose, and limits that are numbers', async t => {
  const page = await open(t, `<form hx-post="/go" ${tool('polish')}>${box('tags', 'A', 'a')}${box('tags', 'B', 'b')}
    <fieldset aria-description="Pick one."><legend>Size</legend><label><input type="radio" name="size" value="s" aria-description="RADIOWORD">S</label></fieldset>
    <select name="sec" aria-label="Sec"><option value="s1" hx-handrail:secret>S1</option></select>
    <select name="off" aria-label="Off"><option value="o1" disabled>O1</option></select>
    <label>Amount <input type="number" name="amt" min="10px" max=""></label><label>Count <input type="number" name="n" min="-1.5" max="1e2"></label>
    <button>Go</button></form>
    <form hx-post="/must" ${tool('must')}><select name="sec" aria-label="Sec" required><option value="s1" hx-handrail:secret>S1</option></select><button>Go</button></form>`, { scripts });
  const published = await tools(page);
  assert.deepEqual(published.map(({ name }) => name), ['polish']);
  const { properties } = published[0].inputSchema;
  assert.deepEqual(Object.keys(properties), ['tags', 'size', 'amt', 'n']);
  assert.equal('description' in properties.tags, false);
  assert.equal(properties.size.description, 'Size Pick one.');
  assert.deepEqual([properties.amt, properties.n], [{ type: 'number', description: 'Amount' }, { type: 'number', minimum: -1.5, maximum: 100, description: 'Count' }]);
  assert.deepEqual(await page.evaluate(() => warned), []);
});
