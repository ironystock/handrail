import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, sent } from './helpers.mjs';
import { ASK, act, answer, assertOk, begin, codeOf, openAsking, press, question, result, settled } from './acting.mjs';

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
