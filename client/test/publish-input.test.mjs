// The input of a named tool, and of the page tools, is held to their schemas and to act's limits (§7.1, §7.3, §14.2).
// Against a stand-in document.modelContext; none of it is a browser's support.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeOf, settled } from './acting.mjs';
import { openPublishing, publish, run } from './webmcp.mjs';

const NUKE = '<button hx-post="/nuke" hx-swap="none" hx-handrail:tool="nuke" hx-handrail:description="Nuke.">Nuke</button>';
const boxes = n => Array.from({ length: n }, (_, i) => `<label><input type="checkbox" name="tags" value="t${i}">T${i}</label>`).join('');

test('§7.3 only a plain object is an input: a Date, Map or RegExp is bad-call, not {}', async t => {
  const page = await openPublishing(t, NUKE);
  await publish(page);
  const codes = await page.evaluate(async () => {
    const tries = [new Date(), new Map([['x', 1]]), /re/, new Set(), Object.create(null)];
    const out = [];
    for (const input of tries) {
      out.push((await htmx.handrail.call('nuke', input)).error?.code);
      out.push(JSON.parse(await document.modelContext.executeTool('nuke', input)).error?.code);
      out.push(htmx.handrail.query(input).error?.code);
    }
    return out;
  });
  assert.deepEqual(codes, [...Array(12).fill('bad-call'), undefined, undefined, undefined], 'the twin: an object with no prototype is plain');
  assert.deepEqual(await settled(page), ['POST /nuke', 'POST /nuke']);
});

test('§14.2 a checkbox group counts as one value, and act\'s limits hold: long values, long lists, gaps and a long row', async t => {
  const page = await openPublishing(t, `<form hx-post="/tags" hx-swap="none" hx-handrail:tool="tags" hx-handrail:description="Tags.">${boxes(60)}
    <label>Note <input name="note"></label><button>Save</button></form>
    <table><tr><td>Alice</td><td><button hx-post="/row" hx-swap="none" hx-handrail:tool="row_act" hx-handrail:description="Row.">Go</button></td></tr></table>`);
  await publish(page);
  assert.equal(codeOf(await run(page, 'tags', { tags: ['t59'] })), 'ok', 'sixty boxes and a submit are more than 50 steps');
  const codes = await page.evaluate(async () => {
    const gap = [];
    gap[1] = 't1';
    const tries = [['tags', { tags: gap }], ['tags', { tags: Array(1001).fill('t1') }], ['tags', { note: 'n'.repeat(10001) }],
      ['tags', { tags: ['t1'.repeat(5001)] }], ['row_act', { row: 'a'.repeat(1001) }], ['row_act', { row: 'a'.repeat(1000) }]];
    const out = [];
    for (const [name, input] of tries) out.push(JSON.parse(await document.modelContext.executeTool(name, input)));
    return out.map(({ ok, error }) => ok ? 'ok' : `${error.code}/${error.outcome}`);
  });
  assert.deepEqual(codes, ['bad-call/not-done', 'invalid/not-done', 'invalid/not-done', 'invalid/not-done', 'bad-call/not-done', 'not-found/not-done']);
  assert.deepEqual(await settled(page), ['POST /tags tags=t59&note=']);
});

test('§7.1, §7.3 handrail_snapshot takes no input, and a signal that throws is bad-call, through WebMCP and call', async t => {
  const page = await openPublishing(t, NUKE);
  await publish(page);
  const said = await page.evaluate(async () => {
    const execute = name => standIn.tools.get(name).execute;
    const snap = input => [execute('handrail_snapshot')(input, {}), htmx.handrail.call('handrail_snapshot', input)];
    const outs = await Promise.all([undefined, {}, { extra: 1 }, 'x', []].flatMap(snap));
    const odd = { get signal() { throw new Error('broke'); } };
    const signals = await Promise.all([execute('nuke')({}, odd), execute('handrail_act')({ steps: [{ do: 'press', label: 'Nuke' }] }, odd)]);
    return [...outs.map(out => out.error?.code ?? out.controls.length), ...signals.map(({ error }) => `${error.code}/${error.outcome}`)];
  });
  assert.deepEqual(said, [1, 1, 1, 1, 'bad-call', 'bad-call', 'bad-call', 'bad-call', 'bad-call', 'bad-call', 'bad-call/not-done', 'bad-call/not-done']);
  assert.deepEqual(await settled(page), []);
});
