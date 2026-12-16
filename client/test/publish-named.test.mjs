// Publishing named tools (§14.4, §14.5) against a stand-in document.modelContext. None of it is a browser's support.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeOf, pause, settled } from './acting.mjs';
import { swap } from './helpers.mjs';
import { listed, openPublishing, publish, run, seen } from './webmcp.mjs';

const WARN = 'window.warned = []; console.warn = (...said) => { warned.push(said.join(" ")); };';
const scripts = { '/warn.js': WARN };
const tool = (name, description = 'D') => `hx-handrail:tool="${name}" hx-handrail:description="${description}"`;
const FORM = `<form id="f" hx-post="/save" ${tool('save_note', 'Save a note.')} aria-label="Notes"><label>Note <input name="note" required></label><button>Save</button></form>`;
const ROWS = `<ul id="rows">${['Alex', 'Sam'].map((who, i) => `<li id="r${i}">${who} <button hx-delete="/m/${i}" hx-target="closest li" hx-swap="delete"
  hx-handrail:confirm="Removes ${who}." ${tool('remove_member', 'Remove a member.')}>Remove</button></li>`).join('')}</ul>`;
const LINK = `<a href="/report" hx-get="/report" hx-target="#out" ${tool('open_report', 'Open the report.')}>Report</a><p id="out"></p>`;
const names = async page => (await listed(page)).map(({ name }) => name).sort();
const registered = page => page.evaluate(() => standIn.registered);
const titles = page => page.evaluate(() => ['save_note', 'remove_member'].map(name => standIn.tools.get(name)?.title));

test('§14.4, §14.5 publish registers named tools with their hints; page: false gives only them, named: false none', async t => {
  let page = await openPublishing(t, FORM + ROWS + LINK, {}, { scripts });
  assert.deepEqual((await publish(page)).tools, ['handrail_snapshot', 'handrail_query', 'handrail_act'], 'tools lists only the page tools');
  await page.waitForFunction(() => standIn.tools.size === 6);
  const hints = Object.fromEntries((await listed(page)).map(({ name, annotations }) => [name, annotations]));
  assert.deepEqual([hints.save_note, hints.remove_member, hints.open_report], [
    { readOnlyHint: false, untrustedContentHint: true, consequentialHint: false },
    { readOnlyHint: false, untrustedContentHint: true, consequentialHint: true },
    { readOnlyHint: true, untrustedContentHint: true, consequentialHint: false }]);
  assert.deepEqual(await titles(page), ['Notes', 'Remove']);
  page = await openPublishing(t, FORM, {}, { scripts });
  assert.deepEqual((await publish(page, 'return true;', 'page: false')).tools, []);
  await page.waitForFunction(() => standIn.tools.size === 1);
  assert.deepEqual(await names(page), ['save_note']);
  page = await openPublishing(t, FORM, {}, { scripts });
  await publish(page, 'return true;', 'named: false');
  await pause(page, 50);
  assert.deepEqual(await names(page), ['handrail_act', 'handrail_query', 'handrail_snapshot']);
});

test('§13.3, §14 execute resolves, says webmcp and the tool to both rules, and a confirm needs a person', async t => {
  const page = await openPublishing(t, FORM + ROWS, {}, { scripts: { ...scripts, '/rule.js': 'window.mine = []; htmx.handrail.use({ allow: about => { mine.push(about); return "approve"; }, ruleApproval: true });' } });
  await publish(page, 'return about.tool !== "save_note" || about.do !== "submit";');
  await page.waitForFunction(() => standIn.tools.size === 5);
  assert.equal(codeOf(await run(page, 'remove_member', { row: 'Sam' })), 'needs-person/not-done', '"approve" answers nothing');
  for (const input of [null, { note: 1 }, { note: 'x', more: 1 }]) assert.equal(codeOf(await run(page, 'save_note', input)), 'bad-call/not-done');
  assert.equal(codeOf(await run(page, 'save_note', { note: 'hello' })), 'refused/not-done', 'the published rule says no');
  const about = [...await seen(page), ...await page.evaluate(() => mine)];
  assert.ok(about.length > 0 && about.every(({ via, tool: name }) => via === 'webmcp' && ['save_note', 'remove_member'].includes(name)), JSON.stringify(about));
  await page.evaluate(() => document.getElementById('f').remove()); // htmx doesn't see this, so nothing is withdrawn yet
  assert.equal(codeOf(await run(page, 'save_note', { note: 'x' })), 'gone/not-done');
  const stale = await page.evaluate(async () => {
    const { execute } = standIn.tools.get('remove_member');
    published.unpublish();
    return execute({ row: 'Alex' }, { signal: new AbortController().signal });
  });
  assert.equal(codeOf(stale), 'refused/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§14.4 after each response, only the tools that changed are withdrawn or registered again', async t => {
  const page = await openPublishing(t, `${FORM}${ROWS}<div id="slot"></div>`, {}, { scripts, routes: {
    '/link': LINK, '/other': '<p>Nothing</p>', '/form2': FORM.replace('Save a note.', 'Save a short note.'), '/empty': '' } });
  await publish(page, 'return true;', 'page: false');
  await page.waitForFunction(() => standIn.tools.size === 2);
  const before = await registered(page);
  await swap(page, '/link', '#slot', 'innerHTML');
  await page.waitForFunction(() => standIn.tools.has('open_report'));
  await swap(page, '/other', '#out', 'innerHTML');
  await swap(page, '/empty', '#r0', 'delete');
  await pause(page, 50);
  assert.equal(await registered(page), before + 1, 'one row going changes nothing');
  const description = () => page.evaluate(() => standIn.tools.get('save_note')?.description);
  await swap(page, '/form2', '#f', 'outerHTML');
  await page.waitForFunction(() => standIn.tools.get('save_note')?.description === 'Save a short note.');
  assert.equal(await registered(page), before + 2, 'withdrawn and registered again under its name in one turn');
  await swap(page, '/empty', '#r1', 'delete');
  await page.waitForFunction(() => !standIn.tools.has('remove_member'));
  assert.deepEqual([await names(page), await description()], [['open_report', 'save_note'], 'Save a short note.']);
  assert.deepEqual(await page.evaluate(() => warned), []);
});

test('§14.4 a name another script has taken is skipped with one warning; unpublish stops everything', async t => {
  const page = await openPublishing(t, `${FORM}${LINK}<div id="slot"></div>`, { taken: ['save_note'] }, { scripts, routes: { '/again': ROWS } });
  await publish(page);
  await page.waitForFunction(() => standIn.tools.has('open_report'));
  await swap(page, '/again', '#slot', 'innerHTML');
  await page.waitForFunction(() => standIn.tools.has('remove_member'));
  assert.equal(await page.evaluate(() => standIn.tools.get('save_note').description), 'Theirs.');
  assert.deepEqual(await page.evaluate(() => warned), ['handrail: the tool "save_note" isn\'t published: another script has taken the name.']);
  await page.evaluate(() => published.unpublish());
  assert.deepEqual(await names(page), ['save_note']);
  const count = await registered(page);
  await swap(page, '/again', '#slot', 'innerHTML');
  await pause(page, 50);
  assert.deepEqual([await registered(page), await names(page)], [count, ['save_note']]);
});

test('§14.5 the hints come from every request that using the tool can make, as the client predicts them', async t => {
  const page = await openPublishing(t, `<form ${tool('del_item')}><button hx-delete="/items/1">Delete</button></form>
    <button hx-get="/c1" hx-config='{"method":"DELETE"}' ${tool('cfg_del')}>C1</button><button hx-get="/c2" hx-config="method:post" ${tool('cfg_post')}>C2</button>
    <button id="b" hx-get="/ping" ${tool('ping')}>Ping</button><div hx-delete="/nuke" hx-trigger="click from:#b"></div>
    <div hx-post="/log"><button hx-get="/inner" ${tool('inner')}>Inner</button></div><button hx-get="/look" ${tool('look')}>Look</button>
    <button id="c" hx-get="/c" ${tool('asks')}>C</button><div hx-get="/x" hx-trigger="click from:#c" hx-confirm="Sure?"></div>`, {}, { scripts });
  await publish(page, 'return true;', 'page: false');
  await page.waitForFunction(() => standIn.tools.size === 7);
  const hints = Object.fromEntries((await listed(page)).map(({ name, annotations: { readOnlyHint, consequentialHint } }) =>
    [name, `${readOnlyHint} ${consequentialHint}`]));
  assert.deepEqual(hints, { del_item: 'false true', cfg_del: 'false true', cfg_post: 'false false', ping: 'false true',
    inner: 'false false', look: 'true false', asks: 'false true' });
});

test('§10.2 a secret tool is never registered, so no later warning can name it', async t => {
  const page = await openPublishing(t, `<div hx-handrail:secret><button hx-post="/s" ${tool('SECRETNAME')}>S</button></div>${LINK}`,
    { taken: ['SECRETNAME'] }, { scripts });
  await publish(page, 'return true;', 'page: false');
  await page.waitForFunction(() => standIn.tools.has('open_report'));
  await pause(page, 50);
  assert.deepEqual(await page.evaluate(() => warned), ['handrail: a tool isn\'t published: it is secret.']);
});
