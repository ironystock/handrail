// Calls through WebMCP (§10.4, §13.3), against a stand-in document.modelContext. None of it is a browser's support.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVENTS, act, assertOk, codeOf, pause, press, settled, warned } from './acting.mjs';
import { actHere, listed, openPublishing, publish, run, seen } from './webmcp.mjs';

const MARKED = '<button hx-post="/x" hx-handrail:confirm="Sure?">Go</button>';
const YES = 'confirm: () => { window.asked = (window.asked ?? 0) + 1; return true; }';
const script = text => ({ '/page.js': text });

test('§13.3 execute always resolves: bad input, no input, a rule that throws, and handrail failing', async t => {
  const page = await openPublishing(t, '<button hx-post="/x">Go</button>', {}, { allow: /rule broke|inside broke/ });
  await publish(page, 'if (about.request) throw new Error("rule broke"); return true;');
  for (const input of [null, 'steps', { steps: [] }, { steps: [{ do: 'jump', label: 'Go' }] }]) {
    assert.equal(codeOf(await run(page, 'handrail_act', input)), 'bad-call/not-done', JSON.stringify(input));
  }
  for (const input of [null, [], { nope: 1 }]) assert.equal((await run(page, 'handrail_query', input)).error.code, 'bad-call');
  assert.equal((await run(page, 'handrail_query', undefined)).total, 1, 'no input is an empty query');
  assert.equal(codeOf(await actHere(page, press('Go'))), 'refused/not-done');
  const inside = await page.evaluate(async () => {
    const execute = name => standIn.tools.get(name).execute;
    const steps = [{ do: 'press', label: 'Go' }];
    const odd = await execute('handrail_act')({ steps }, { signal: 'stop' });
    const broken = await execute('handrail_act')({ steps }, { get signal() { throw new Error('inside broke'); } });
    Object.defineProperty(document, 'title', { get() { throw new Error('inside broke'); } });
    return [odd, broken, await execute('handrail_snapshot')({}, null)].map(({ ok, error }) => [ok, error.code, error.outcome]);
  });
  assert.deepEqual(inside, [[false, 'bad-call', 'not-done'], [false, 'bad-call', 'not-done'], [false, 'refused', 'not-done']]);
  assert.deepEqual(await settled(page), []);
});

test('§10.4 with no rule of the page\'s, the published one is asked about the step and every linked request', async t => {
  const page = await openPublishing(t, `<form aria-label="F" method="post" action="/native"><button>Send</button></form><button hx-delete="/d">Delete</button><button id="b">Plain</button><p hx-delete="/item" hx-trigger="click from:#b"></p>
    <label>Plan <select id="s" name="p" hx-put="/plan"><option>free</option><option>paid</option></select></label>
    <button hx-post="/save">Save</button><p hx-delete="/after" hx-trigger="saved from:body"></p>`, {},
  { routes: { '/save': { headers: { 'HX-Trigger': 'saved' } } } });
  await publish(page, 'return !about.request || (about.request.method === "POST" && about.request.path !== "/native");');
  assert.equal(codeOf(await actHere(page, press('Send'))), 'refused/not-done', 'a native form: no linked request');
  assert.equal(codeOf(await actHere(page, press('Delete'))), 'refused/not-done');
  assert.equal(codeOf(await actHere(page, press('Plain'))), 'refused/not-done');
  assert.equal(codeOf(await actHere(page, { do: 'set', label: 'Plan', value: 'paid' })), 'refused/not-done');
  assert.equal(await page.inputValue('#s'), 'free');
  const saved = await actHere(page, press('Save'));
  assertOk(saved, ['POST /save 200']);
  assert.deepEqual(warned(saved), ['follow-up-failed']);
  const asked = (await seen(page)).filter(({ request }) => request).map(({ request, via }) => `${via} ${request.method} ${request.path}`);
  assert.deepEqual(asked, ['webmcp POST /native', 'webmcp DELETE /d', 'webmcp DELETE /item', 'webmcp PUT /plan', 'webmcp POST /save', 'webmcp DELETE /after']);
  assert.deepEqual(await settled(page), ['POST /save']);
});

test('§10.4 both rules must permit; the page\'s is asked first, and the published one never about the page\'s calls', async t => {
  const page = await openPublishing(t, '<button hx-post="/x">Go</button><button hx-post="/y">No</button><button hx-post="/z">Stop</button>', {},
    { scripts: script('htmx.handrail.use({ allow: about => { const said = about.control.label !== "No"; about.control.label = "Lies"; return said; } });') });
  await publish(page, 'return about.control.label !== "Stop";');
  assert.equal(codeOf(await actHere(page, press('No'))), 'refused/not-done');
  assert.equal(codeOf(await actHere(page, press('Stop'))), 'refused/not-done');
  assertOk(await actHere(page, press('Go')));
  const before = await seen(page);
  assert.deepEqual(before.map(({ control }) => control.label), ['Stop', 'Go', 'Go'], 'never "No", and its own copy');
  assertOk(await act(page, press('Go')));
  assertOk(await act(page, press('Stop')));
  assert.equal((await seen(page)).length, before.length);
  assert.deepEqual(await settled(page), ['POST /x', 'POST /x', 'POST /z']);
});

test('§10.4 through WebMCP "approve" answers no confirm, from either rule', async t => {
  let page = await openPublishing(t, MARKED, {}, { scripts: script(`htmx.handrail.use({ ruleApproval: true, allow: () => 'approve', ${YES} });`) });
  await publish(page, 'return "approve";');
  const done = await actHere(page, press('Go'));
  assertOk(done);
  assert.deepEqual([await page.evaluate(() => window.asked), done.steps[0].requests[0].approvedBy], [1, 'person']);
  page = await openPublishing(t, MARKED, {}, { scripts: script('htmx.handrail.use({ ruleApproval: true, allow: () => "approve" });') });
  await publish(page, 'return "approve";');
  assert.equal(codeOf(await actHere(page, press('Go'))), 'needs-person/not-done');
  assertOk(await act(page, press('Go')), ['POST /x 204']);
});

test('§4.6, §13.3 the events and the rule say webmcp, and the input can\'t change that', async t => {
  const page = await openPublishing(t, '<button hx-post="/x">Go</button>', {}, { scripts: script(EVENTS) });
  await publish(page);
  assertOk(await actHere(page, press('Go')));
  for (const input of [{ steps: [press('Go')], via: 'page' }, { steps: [press('Go', { via: 'page' })] }]) {
    assert.equal(codeOf(await run(page, 'handrail_act', input)), 'bad-call/not-done');
  }
  const heard = await page.evaluate(() => window.heard.map(([name, { via }]) => `${name} ${via}`));
  assert.deepEqual(heard, ['before:step webmcp', 'after:step webmcp', 'after:act webmcp']);
  assert.deepEqual((await seen(page)).map(({ via }) => via), ['webmcp', 'webmcp']);
});

test('§9.5, §13.3 the execution signal cancels the call', async t => {
  const page = await openPublishing(t, '<button hx-post="/x">Go</button>');
  await publish(page, 'return about.request ? new Promise(resolve => { window.decide = resolve; }) : true;');
  const done = await page.evaluate(async () => {
    const stopper = new AbortController();
    const result = document.modelContext.executeTool('handrail_act', { steps: [{ do: 'press', label: 'Go' }] }, { signal: stopper.signal });
    while (!window.decide) await new Promise(resolve => setTimeout(resolve, 10));
    stopper.abort();
    return JSON.parse(await result);
  });
  assert.equal(codeOf(done), 'aborted/not-done');
  await page.evaluate(() => window.decide(true));
  await pause(page, 50);
  assert.deepEqual(await settled(page), []);
});

test('§13.2 a call that is running when unpublish comes finishes under the rule it began with', async t => {
  const page = await openPublishing(t, '<button hx-post="/x">Go</button>');
  await publish(page, 'return about.request ? new Promise(resolve => { window.decide = resolve; }) : true;');
  await page.evaluate(() => {
    window.pending = document.modelContext.executeTool('handrail_act', { steps: [{ do: 'press', label: 'Go' }] });
  });
  await page.waitForFunction(() => window.decide);
  await page.evaluate(() => { window.stale = standIn.tools.get('handrail_act').execute; window.published.unpublish(); });
  assert.deepEqual(await listed(page), []);
  assert.equal((await publish(page, 'return false;')).supported, true);
  await page.evaluate(() => window.decide(true));
  assertOk(JSON.parse(await page.evaluate(() => window.pending)), ['POST /x 204']);
  assert.equal(codeOf(await actHere(page, press('Go'))), 'refused/not-done');
  const stale = await page.evaluate(() => window.stale({ steps: [{ do: 'press', label: 'Go' }] }, {}));
  assert.deepEqual([stale.error.code, /withdrawn/.test(stale.error.message)], ['refused', true], 'an execute called after unpublish');
  assert.deepEqual(await settled(page), ['POST /x']);
});
