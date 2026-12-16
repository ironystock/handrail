import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, sent } from './helpers.mjs';
import { ASK, act, answer, assertOk, begin, cancel, codeOf, openAsking, pause, press, question, result, settled } from './acting.mjs';

const MARKED = '<button hx-post="/x" hx-handrail:confirm="Sure?">Go</button>';
/** A page whose rule is the body of `allow`. `seen` holds what it was given. */
const ruled = (t, body, rule, { use = '', ...options } = {}) => open(t, body, { ...options, scripts: {
  '/rule.js': `window.seen = []; window.asked = 0;
    htmx.handrail.use({ allow: (about, { signal }) => { seen.push(about); ${rule} }, ${use} });`, ...options.scripts } });
const seen = page => page.evaluate(() => window.seen);
/** A person who always says yes, and is counted. */
const YES = 'confirm: () => { asked += 1; return true; }';
const asked = page => page.evaluate(() => window.asked);

test('§10.4 asked once for the step, then for each linked request while it is held, with what it will send', async t => {
  const page = await ruled(t, `<form aria-label="F" hx-post="/save?x=1" hx-swap="none"><label>Name <input name="n"></label><button name="go" value="1">Save</button></form>
    <p hx-get="/list" hx-trigger="saved from:body"></p>`, 'return true;', { routes: { '/save': { headers: { 'HX-Trigger': 'saved' } } } });
  assertOk(await act(page, { do: 'set', label: 'Name', value: 'Ada' }, press('Save'), { do: 'expect', label: 'Save' }));
  const all = await seen(page);
  assert.deepEqual(all.map(one => [one.do, one.control.label, one.request && `${one.request.method} ${one.request.path}`]), [
    ['set', 'Name', undefined], ['press', 'Save', undefined], ['press', 'Save', 'POST /save'], ['press', 'Save', 'GET /list']]);
  assert.deepEqual([all[0].value, all[0].via, 'entries' in all[1], 'sentence' in all[1]], ['Ada', 'page', false, false]);
  assert.deepEqual(all[2].entries, [{ label: null, name: 'x', value: '1' }, { label: 'Name', name: 'n', value: 'Ada', setByAgent: true }, { label: 'Save', name: 'go', value: '1' }]);
  // Described in full, unlike what the confirm handler gets.
  assert.equal(all[2].control.request, 'POST /save');
});

test('§10.4 an htmx request\'s confirm is in the question about the request, not the one about the step', async t => {
  const page = await ruled(t, '<button hx-delete="/x/1" hx-swap="none" hx-handrail:confirm="Deletes one.">Delete</button>', 'return true;', { use: YES });
  assertOk(await act(page, press('Delete')), ['DELETE /x/1 204']);
  const [step, request, ...more] = await seen(page);
  assert.deepEqual([more.length, 'sentence' in step, 'request' in step, request.sentence, request.request.method], [0, false, false, 'Deletes one.', 'DELETE']);
});

test('§10.4 a direct action is asked about once, with its request', async t => {
  const page = await ruled(t, '<form aria-label="F" method="post" action="/native"><label>Name <input name="n" value="x"></label><button hx-handrail:confirm="Sure?">Send</button></form>',
    'return false;', { use: YES });
  const { error } = await act(page, press('Send'));
  assert.deepEqual([error.code, error.outcome], ['refused', 'not-done']);
  const [one, ...more] = await seen(page);
  assert.deepEqual([more.length, one.request, one.entries, one.sentence], [0, { method: 'POST', path: '/native' }, [{ label: 'Name', name: 'n', value: 'x' }], 'Sure?']);
  assert.deepEqual([await asked(page), await settled(page)], [0, []], 'the rule is asked before the person');
});

test('§10.4 refusing the step: nothing is dispatched', async t => {
  const page = await ruled(t, '<button id="b" hx-post="/x">Go</button><button hx-post="/y">Next</button>', 'return about.control.label !== "Go";',
    { scripts: { '/n.js': 'window.clicks = 0; document.getElementById("b")?.addEventListener("click", () => { clicks += 1; }); document.addEventListener("click", () => { clicks += 1; });' } });
  assert.equal(codeOf(await act(page, press('Go'), press('Next'))), 'refused/not-done');
  assert.deepEqual([await page.evaluate(() => window.clicks), await settled(page)], [0, []]);
});

test('§10.4 refusing per request: from:, a select, and a follow-up', async t => {
  const page = await ruled(t, `<button id="b">Plain</button><p hx-delete="/item" hx-trigger="click from:#b"></p>
    <label>Plan <select id="s" name="p" hx-put="/plan"><option>free</option><option>paid</option></select></label>
    <button hx-post="/save">Save</button><p hx-delete="/after" hx-trigger="saved from:body"></p>`,
  'return !about.request || about.request.method === "POST";', { routes: { '/save': { headers: { 'HX-Trigger': 'saved' } } } });
  assert.equal(codeOf(await act(page, press('Plain'))), 'refused/not-done');
  assert.equal(codeOf(await act(page, { do: 'set', label: 'Plan', value: 'paid' })), 'refused/not-done');
  assert.equal(await page.inputValue('#s'), 'free', 'the old value is put back (§8.2)');
  const done = await act(page, press('Save'));
  assertOk(done, ['POST /save 200']);
  assert.deepEqual(done.steps[0].warnings.map(({ code, message }) => [code, /refused/.test(message)]), [['follow-up-failed', true]]);
  assert.deepEqual(await settled(page), ['POST /save']);
});

test('§10.4 one of two primary requests is refused: the step fails, and the other\'s fate is told', async t => {
  const page = await ruled(t, '<button id="b" hx-post="/a">Go</button><p hx-post="/b" hx-trigger="click from:#b"></p>', 'return about.request?.path !== "/b";');
  assert.equal(codeOf(await act(page, press('Go'))), 'refused/unknown');
  assert.deepEqual(await settled(page), ['POST /a']);
});

test('§10.4 only true and "approve" permit, at once or as a promise', async t => {
  const rules = [['return true', true], ['return "approve"', true], ['return Promise.resolve(true)', true], ['return new Promise(r => setTimeout(r, 20, "approve"))', true],
    ['return 1', false], ['return "true"', false], ['return undefined', false], ['return {}', false], ['return Promise.resolve(1)', false],
    ['throw new Error("rule broke")', false], ['return Promise.reject(new Error("rule broke"))', false],
    ['return { get then() { throw new Error("rule broke"); } }', false]];
  for (const when of ['true', '!about.request', 'about.request']) {
    const page = await open(t, '<button hx-post="/x">Go</button>', { allow: /rule broke/ });
    let before = 0;
    for (const [rule, ok] of rules) {
      await page.evaluate(`htmx.handrail.use({ allow: about => { if (!(${when})) return true; ${rule}; } })`);
      assert.equal(codeOf(await act(page, press('Go'))), ok ? 'ok' : 'refused/not-done', `${rule}, ${when}`);
      const now = (await settled(page)).length;
      assert.equal(now - before, ok ? 1 : 0, `${rule}, ${when}`);
      before = now;
    }
  }
});

test('§10.4 a rule that takes longer than confirmTimeout refuses, and is told', async t => {
  const page = await ruled(t, '<button hx-post="/x">Go</button>', 'if (!about.request) return true; return new Promise(resolve => { window.late = resolve; signal.addEventListener("abort", () => { window.told = true; }); });',
    { config: '{"handrail": {"confirmTimeout": 80}}' });
  assert.equal(codeOf(await act(page, press('Go'))), 'refused/not-done');
  await page.evaluate(() => window.late(true));
  assert.deepEqual([await page.evaluate(() => window.told), await settled(page)], [true, []]);
});

test('§9.5 time spent in allow isn\'t the step\'s, and cancelling during it drops the request', async t => {
  const rule = 'return new Promise(resolve => setTimeout(resolve, 150, true));';
  let page = await ruled(t, '<button hx-post="/x">Go</button>', rule, { config: '{"handrail": {"timeout": 100}}' });
  assertOk(await act(page, press('Go')));
  for (const when of [1, 2]) {
    page = await ruled(t, '<button hx-post="/x">Go</button>', 'return new Promise(resolve => { window.decide = resolve; });');
    await begin(page, press('Go'));
    await page.waitForFunction(() => window.seen.length === 1);
    if (when === 2) {
      await page.evaluate(() => window.decide(true)); // for the step; the next question is about its request
      await page.waitForFunction(() => window.seen.length === 2);
    }
    await cancel(page);
    assert.equal(codeOf(await result(page)), 'aborted/not-done');
    await page.evaluate(() => window.decide(true));
    await pause(page, 50);
    assert.deepEqual(await settled(page), []);
  }
});

test('§10.4 ruleApproval: only true, with "approve", returned for the request itself, answers a confirm', async t => {
  const cases = [
    // use, what allow returns, is the person asked, approvedBy
    ['ruleApproval: true', 'return "approve"', 0, 'rule'],
    ['ruleApproval: true', 'return Promise.resolve("approve")', 0, 'rule'],
    ['ruleApproval: true', 'return true', 1, 'person'],
    ['ruleApproval: true', 'return about.request ? true : "approve"', 1, 'person'],
    ['ruleApproval: true', 'return about.request ? "approve" : true', 0, 'rule'],
    ['ruleApproval: false', 'return "approve"', 1, 'person'],
    ['', 'return "approve"', 1, 'person']
  ];
  for (const markup of [MARKED, '<button hx-post="/x" hx-confirm="Sure?">Go</button>']) {
    for (const [use, rule, people, by] of cases) {
      const page = await ruled(t, markup, rule, { use: `${YES}, ${use}` });
      const done = await act(page, press('Go'));
      assertOk(done);
      assert.deepEqual([await asked(page), done.steps[0].requests[0].approvedBy, done.steps[0].approvedBy], [people, by, undefined], `${use}; ${rule}`);
      assert.equal((await settled(page)).length, 1);
    }
  }
});

test('§10.4 ruleApproval must be true itself, and setting allow alone turns it off', async t => {
  const page = await open(t, MARKED, { scripts: { '/ask.js': ASK } });
  const tryWith = async script => {
    await page.evaluate(script);
    return codeOf(await act(page, press('Go')));
  };
  assert.equal(await tryWith('htmx.handrail.use({ confirm: null, ruleApproval: true, allow: () => "approve" })'), 'ok');
  assert.equal(await tryWith('htmx.handrail.use({ allow: () => "approve" })'), 'needs-person/not-done');
  for (const value of ['"true"', '1', '{}']) {
    await page.evaluate(`try { htmx.handrail.use({ ruleApproval: ${value}, allow: () => "approve" }) } catch {}`);
    assert.equal(codeOf(await act(page, press('Go'))), 'needs-person/not-done', value);
  }
  assert.equal((await settled(page)).length, 1);
});

test('§10.4 without a handler, a rule may still approve; one that only permits needs a person', async t => {
  let page = await ruled(t, MARKED, 'return about.request ? "approve" : true', { use: 'ruleApproval: true' });
  assertOk(await act(page, press('Go')));
  page = await ruled(t, MARKED, 'return true', { use: 'ruleApproval: true' });
  assert.equal(codeOf(await act(page, press('Go'))), 'needs-person/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§10.4 each request of a step needs its own "approve"', async t => {
  const page = await ruled(t, '<button id="b" hx-post="/a" hx-confirm="A?">Go</button><p hx-post="/b" hx-trigger="click from:#b" hx-confirm="B?"></p>',
    'return about.request?.path === "/a" ? "approve" : true', { use: 'ruleApproval: true, confirm: ({ sentence }) => { asked += 1; window.last = sentence; return false; }' });
  assert.equal(codeOf(await act(page, press('Go'))), 'declined/unknown');
  assert.deepEqual([await asked(page), await page.evaluate(() => window.last), await settled(page)], [1, 'B?', ['POST /a']]);
});

test('§10.4 a direct action is approved by the step\'s answer', async t => {
  const page = await ruled(t, '<form aria-label="F" method="dialog"></form><details hx-handrail:confirm="Opens."><summary>More</summary><p>x</p></details>', 'return "approve"', { use: `ruleApproval: true, ${YES}` });
  const done = await act(page, { do: 'open', label: 'More' });
  assertOk(done);
  assert.deepEqual([done.steps[0].approvedBy, await asked(page)], ['rule', 0]);
});

test('§10.4 a rule\'s approval is compared like a person\'s', async t => {
  const page = await ruled(t, MARKED, 'return "approve"', { use: 'ruleApproval: true',
    scripts: { '/edit.js': 'htmx.registerExtension("other", { htmx_before_request: (el, { ctx }) => { ctx.request.body.set("extra", "1"); } });' } });
  assert.equal(codeOf(await act(page, press('Go'))), 'changed/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§10.4 "approve" doesn\'t override what the person has just declined', async t => {
  const page = await ruled(t, MARKED, 'return window.approves ? "approve" : true', { use: 'ruleApproval: true, confirm: () => false' });
  assert.equal(codeOf(await act(page, press('Go'))), 'declined/not-done');
  await page.evaluate(() => { window.approves = true; });
  assert.equal(codeOf(await act(page, press('Go'))), 'declined/not-done');
  assert.deepEqual(await settled(page), []);
  await page.keyboard.press('Shift');
  assertOk(await act(page, press('Go')));
});

test('§10.4 for a browser\'s agent "approve" never answers a confirm', async t => {
  const native = '<details hx-handrail:confirm="Opens."><summary>More</summary><p>x</p></details>';
  const actAs = (page, step) => page.evaluate(given => htmx.handrail.internals.actAs('webmcp', { steps: [given] }), step);
  let page = await ruled(t, MARKED + native, 'return "approve"', { exposed: true, use: `ruleApproval: true, ${YES}` });
  assertOk(await actAs(page, press('Go')));
  assertOk(await actAs(page, { do: 'open', label: 'More' }));
  assert.deepEqual([await asked(page), (await seen(page)).every(one => one.via === 'webmcp')], [2, true]);
  page = await ruled(t, MARKED + native, 'return "approve"', { exposed: true, use: 'ruleApproval: true' });
  assert.equal(codeOf(await actAs(page, press('Go'))), 'needs-person/not-done');
  assert.equal(codeOf(await actAs(page, { do: 'open', label: 'More' })), 'needs-person/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§10.4 a caller can\'t say how the call arrived, and a rule can\'t change what is asked', async t => {
  const page = await ruled(t, MARKED, 'about.via = "mine"; about.control.label = "Lies"; if (about.entries) about.entries.length = 0; return true', { use: 'confirm: about => { window.told = about; return true; }' });
  assertOk(await page.evaluate(() => htmx.handrail.act({ steps: [{ do: 'press', label: 'Go' }] }, { via: 'webmcp', rules: {} })));
  assertOk(await page.evaluate(() => htmx.handrail.call('handrail_act', { steps: [{ do: 'press', label: 'Go' }] }, { via: 'webmcp' })));
  assert.deepEqual((await page.evaluate(() => [window.told.via, window.told.control.label])), ['page', 'Go']);
  const bad = await page.evaluate(() => htmx.handrail.act({ via: 'webmcp', steps: [{ do: 'press', label: 'Go' }] }));
  assert.equal(bad.error.code, 'bad-call');
  assert.equal(sent().length, 2);
});

test('§9.1, §10.4 a call keeps the rules it began with', async t => {
  const page = await openAsking(t, `${MARKED}<button hx-post="/y">Next</button>`);
  await begin(page, press('Go'), press('Next'));
  await question(page);
  await page.evaluate(() => htmx.handrail.use({ allow: () => false, confirm: () => false }));
  await answer(page, true);
  assertOk(await result(page));
  assert.equal(codeOf(await act(page, press('Next'))), 'refused/not-done');
});

test('§10.4 allow isn\'t asked about reads', async t => {
  const page = await ruled(t, MARKED, 'return false');
  await page.evaluate(() => { htmx.handrail.snapshot(); htmx.handrail.query({ text: 'Go' }); });
  assert.deepEqual(await seen(page), []);
});
