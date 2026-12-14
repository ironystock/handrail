import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks, open, sent, without } from './helpers.mjs';
import { act, answer, assertOk, begin, codeOf, gate, openAsking, pause, question, result, settled } from './acting.mjs';

const press = label => ({ do: 'press', label });
/** Runs code from strings for htmx's js: attributes, which a page under script-src 'self' needs an extension for. */
const RUN = `window.ran = 0; htmx.registerExtension('run', { init: api => api.initSecurity(null, null, function () { return () => { ran += 1; }; }) });`;
const PAY = `<form aria-label="Pay" method="post" action="/pay" hx-handrail:confirm="Pays."><label>Amount <input name="amount" value="1"></label>
  <button>Send</button><button formaction="/later" formmethod="get" name="when" value="later">Send later</button></form>`;

test('§10.3 a native form is asked about before dispatch, with what it would send, and then goes', async t => {
  const page = await openAsking(t, PAY, { routes: { '/pay': 'Paid' } });
  await begin(page, { do: 'set', label: 'Amount', value: '250' }, press('Send'));
  const asked = await question(page);
  assert.deepEqual([asked.request, asked.entries], [{ method: 'POST', path: '/pay' }, [{ label: 'Amount', name: 'amount', value: '250', setByAgent: true }]]);
  assert.deepEqual(await settled(page), []);
  const leaving = page.waitForURL('**/pay');
  const done = page.evaluate(() => { window.answer(true); return window.pending; });
  assertOk(await done);
  assert.deepEqual([(await done).steps[1].approvedBy, (await done).navigating.endsWith('/pay')], ['person', true]);
  await leaving;
  assert.deepEqual([sent().at(-1), marks().at(-1)], ['POST /pay amount=250', null], '§12 a native request can\'t carry the header');
});

test('§10.3 several submit buttons: each is asked about with its own formaction and value', async t => {
  const page = await openAsking(t, PAY, { routes: { '/later': 'Later' } });
  await begin(page, press('Send later'));
  const asked = await question(page);
  assert.deepEqual([asked.request, asked.entries.at(-1)], [{ method: 'GET', path: '/later' }, { label: 'Send later', name: 'when', value: 'later' }]);
  await answer(page, false);
  assert.equal(codeOf(await result(page)), 'declined/not-done');
  assert.deepEqual(await settled(page), []);
  await begin(page, { do: 'submit', label: 'Pay' });
  const second = await question(page, 2);
  assert.deepEqual([second.request.path, second.submitter.label], ['/pay', 'Send'], 'a decline of one button isn\'t one of the other');
  await answer(page, false);
  await result(page);
});

test('§10.3 anything that changes while the person reads voids the approval', async t => {
  const changes = ['document.querySelector("[name=amount]").value = "9999"', 'document.querySelector("button").setAttribute("formaction", "/evil")',
    'document.querySelector("button").setAttribute("formmethod", "get")', 'document.querySelector("form").action = "/evil"',
    'document.querySelector("form").setAttribute("hx-handrail:confirm", "Something else.")', 'document.querySelector("button").textContent = "Cancel"',
    'document.querySelector("form").insertAdjacentHTML("beforeend", "<input type=hidden name=x value=y>")', 'document.querySelector("button").disabled = true',
    'document.querySelector("form").remove()', 'document.querySelector("form").setAttribute("inert", "")', 'document.querySelector("button").value = "other"'];
  for (const change of changes) {
    const page = await openAsking(t, PAY, { scripts: { '/change.js': `window.change = () => { ${change}; };` } });
    await begin(page, { do: 'submit', label: 'Pay' });
    await question(page);
    await page.evaluate(() => { window.change(); window.answer(true); });
    const { error } = await result(page);
    assert.ok(['changed', 'disabled', 'gone', 'unreachable'].includes(error?.code), `${change}: ${error?.code}`);
    assert.equal(error.outcome, 'not-done');
    assert.deepEqual(await settled(page), [], change);
  }
});

test('§10.3 a form that is re-rendered as it was, while the person reads, still goes', async t => {
  const page = await openAsking(t, `<div id="box">${PAY}</div>`, { routes: { '/pay': 'Paid' } });
  await begin(page, press('Send'));
  await question(page);
  await page.evaluate(() => { const box = document.getElementById('box'); box.innerHTML = `${box.innerHTML}`; });
  const leaving = page.waitForURL('**/pay');
  await answer(page, true);
  await leaving;
  assert.equal(sent().at(-1), 'POST /pay amount=1');
});

test('§10.3 native links, buttons and fields', async t => {
  const page = await openAsking(t, `<a href="/out?token=1" hx-handrail:confirm="Leaves.">Leave</a><button type="button" id="b" hx-handrail:confirm="Runs.">Run</button>
    <label>Limit <input id="i" value="1" hx-handrail:confirm="Changes the limit."></label><details hx-handrail:confirm><summary>More</summary>x</details>`,
  { scripts: { '/seen.js': 'window.seen = []; for (const n of ["click", "input"]) addEventListener(n, e => seen.push(n), true);' } });
  const cases = [[{ do: 'follow', label: 'Leave' }, 'Leaves.'], [press('Run'), 'Runs.'], [{ do: 'set', label: 'Limit', value: '100' }, 'Changes the limit.'], [{ do: 'open', label: 'More' }, 'Open "More"?']];
  for (const [i, [step, sentence]] of cases.entries()) {
    await begin(page, step);
    const asked = await question(page, i + 1);
    assert.equal(asked.sentence, sentence);
    if (step.do === 'follow') assert.deepEqual([asked.request, asked.entries], [{ method: 'GET', path: '/out' }, [{ label: null, name: 'token', value: '1' }]]);
    if (step.do === 'set') assert.equal(asked.value, '100', 'nothing is sent, so the value has to be said');
    await answer(page, false);
    assert.equal(codeOf(await result(page)), 'declined/not-done');
  }
  assert.deepEqual([await page.evaluate(() => window.seen), await page.inputValue('#i')], [[], '1']);
  await page.keyboard.press('Shift');
  await begin(page, cases[2][0]);
  await question(page, 5);
  await answer(page, true);
  const done = await result(page);
  assert.deepEqual([done.ok, done.steps[0].approvedBy, await page.inputValue('#i')], [true, 'person', '100']);
  assert.deepEqual(await settled(page), []);
});

test('§10.3 both ways: once, passive and from: ask before dispatch as well, and a no sends nothing at all', async t => {
  const link = trigger => `<a href="/native" hx-get="/htmx" hx-trigger="${trigger}" hx-handrail:confirm="Goes.">Go</a>`;
  const form = trigger => `<form aria-label="F" method="post" action="/native" hx-post="/htmx" hx-trigger="${trigger}" hx-handrail:confirm="Goes."><button>Go</button></form>`;
  const cases = [[link('click once'), 'follow'], [link('click passive'), 'follow'], [link('click from:body'), 'follow'], [link('click from:window'), 'follow'],
    [form('submit once'), 'press'], [form('submit passive'), 'press'], [form('submit from:document'), 'press'], [form('click'), 'press']];
  for (const [markup, verb] of cases) {
    const page = await openAsking(t, markup);
    await begin(page, { do: verb, label: 'Go' });
    await question(page);
    await pause(page, 30);
    assert.deepEqual(await settled(page), [], `${markup}: nothing has been dispatched`);
    await answer(page, false);
    assert.equal(codeOf(await result(page)), 'declined/not-done', markup);
    assert.deepEqual(await settled(page), [], markup);
  }
  for (const [markup, verb] of [[link('click[false], click'), 'follow'], [link('click delay:10ms'), 'follow'], [form('submit changed'), 'press']]) {
    const page = await openAsking(t, markup);
    await begin(page, { do: verb, label: 'Go' });
    await question(page);
    await answer(page, true);
    await result(page);
    assert.equal(await page.evaluate(() => window.asked.length), 1, `${markup}: asked once`);
  }
});

test('§10.3 a spent once listener: the approved native action is what happens', async t => {
  const page = await openAsking(t, '<a href="/native" hx-get="/htmx" hx-trigger="click once" hx-handrail:confirm="Goes.">Go</a>', { routes: { '/native': 'Here' } });
  await page.click('a');
  await settled(page);
  await begin(page, { do: 'follow', label: 'Go' });
  await question(page);
  const leaving = page.waitForURL('**/native');
  await answer(page, true);
  await leaving;
  assert.deepEqual(sent().filter(line => !line.includes('sentinel')), ['GET /htmx', 'GET /native']);
});

test('§10.3 backstop: a native action that htmx was expected to stop is stopped, and nothing is sent', async t => {
  // The page takes htmx's listener away between the look and the click, which handrail can't see.
  const stop = 'document.addEventListener("htmx:handrail:before:step", () => { const el = document.querySelector("[hx-get],[hx-post]"); for (const l of el._htmx.listeners) l.fromElt.removeEventListener(l.eventName, l.handler, l); });';
  for (const [markup, verb] of [['<a href="/native" hx-get="/htmx" hx-confirm="Sure?">Go</a>', 'follow'],
    ['<form method="post" action="/native" hx-post="/htmx" hx-handrail:confirm="Goes."><button>Go</button></form>', 'press']]) {
    const page = await openAsking(t, markup, { scripts: { '/stop.js': stop } });
    const done = await act(page, { do: verb, label: 'Go' });
    assert.equal(codeOf(done), 'needs-person/not-done', markup);
    await pause(page, 50);
    assert.deepEqual(await settled(page), [], markup);
  }
});

test('§10.3 backstop: a held request is dropped with it', async t => {
  // Another listener makes the request, so it is held while the link's own click goes native.
  const page = await openAsking(t, '<a id="a" href="/native" hx-get="/htmx" hx-trigger="click">Go</a><p hx-post="/held" hx-trigger="click from:#a" hx-confirm="Sure?"></p>', { scripts: {
    '/stop.js': 'document.addEventListener("htmx:handrail:before:step", () => { const el = document.querySelector("a"); for (const l of el._htmx.listeners) l.fromElt.removeEventListener(l.eventName, l.handler, l); const p = document.querySelector("p"); for (const l of p._htmx.listeners) { l.fromElt.removeEventListener(l.eventName, l.handler, l); document.body.addEventListener("click", () => p._htmx.eventHandler(new CustomEvent("again"))); } });' } });
  assert.equal(codeOf(await act(page, { do: 'follow', label: 'Go' })), 'needs-person/not-done');
  await pause(page, 50);
  assert.deepEqual(await settled(page), []);
});

test('§10.3 backstop: a link within the page is let through', async t => {
  const page = await openAsking(t, '<a href="#part" hx-get="/htmx" hx-confirm="Sure?">Go</a>');
  await begin(page, { do: 'follow', label: 'Go' });
  await question(page);
  await answer(page, true);
  assertOk(await result(page), ['GET /htmx 204']);
  assert.equal(await page.evaluate(() => location.hash), '#part');
});

test('§10.3 js: actions: asked before dispatch, or cancelled before htmx runs them', async t => {
  const button = '<button hx-get="js:go()" hx-handrail:confirm="Runs code.">Go</button>';
  const ran = page => page.evaluate(() => window.ran);
  let page = await openAsking(t, button, { scripts: { '/run.js': RUN } });
  await begin(page, press('Go'));
  assert.equal((await question(page)).request, undefined);
  assert.equal(await ran(page), 0);
  await answer(page, true);
  const done = await result(page);
  assert.deepEqual([done.ok, done.steps[0].approvedBy, await ran(page)], [true, 'person', 1]);
  await begin(page, press('Go'));
  await question(page, 2);
  await answer(page, false);
  assert.equal(codeOf(await result(page)), 'declined/not-done', 'one approval runs it once');
  assert.equal(await ran(page), 1);

  // An owner that the step doesn't name can't be asked about first.
  page = await openAsking(t, '<button id="b" type="button">Go</button><p hx-get="js:go()" hx-trigger="click from:#b" hx-handrail:confirm="Runs code."></p>', { scripts: { '/run.js': RUN } });
  assert.equal(codeOf(await act(page, press('Go'))), 'needs-person/not-done');
  assert.equal(await ran(page), 0);
});

test('§10.3 js: actions and allow: only an answer that is there at once counts', async t => {
  const distant = mark => `<button id="b" type="button">Go</button><p hx-get="js:go()" hx-trigger="click from:#b" ${mark}></p>`;
  const marked = 'hx-handrail:confirm="Runs code."';
  const cases = [['() => true', '', 'ok', 1], ['() => false', '', 'refused/not-done', 0], ['async () => true', '', 'refused/not-done', 0],
    ['() => true', marked, 'needs-person/not-done', 0], ['() => "approve"', marked, 'ok', 1], ['async () => "approve"', marked, 'needs-person/not-done', 0]];
  for (const [rule, mark, code, count] of cases) {
    const page = await open(t, distant(mark), { scripts: { '/run.js': RUN, '/rule.js': `htmx.handrail.use({ allow: ${rule}, ruleApproval: true });` } });
    assert.equal(codeOf(await act(page, press('Go'))), code, `${rule} ${mark}`);
    assert.equal(await page.evaluate(() => window.ran), count, `${rule} ${mark}`);
  }
});

test('§9.2 the person\'s own request keeps its queue while a native question is asked', async t => {
  const slow = gate();
  const page = await openAsking(t, `${PAY}<button hx-post="/x">Mine</button>`, { routes: { '/x': async () => { await slow.opened; return ''; } } });
  await begin(page, press('Send'));
  await question(page);
  await page.getByText('Mine').click();
  await page.waitForFunction(() => document.querySelector('.htmx-request'));
  await answer(page, false);
  assert.deepEqual(without((await result(page)).error, 'message'), { step: 1, code: 'declined', outcome: 'not-done' });
  slow.open();
  assert.deepEqual(await settled(page), ['POST /x']);
});
