// Nothing unapproved goes out: the last comparison, hidden hooks and things that throw (§10.3 steps 5 and 6).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from '../build.mjs';
import { open, sent } from './helpers.mjs';
import { ASK, act, answer, assertOk, begin, codeOf, openAsking, pause, question, result, settled } from './acting.mjs';

const press = label => ({ do: 'press', label });
const MARKED = '<button hx-post="/x" hx-vals=\'{"a": "1"}\' hx-target="#t" hx-handrail:confirm="Sure?">Go</button><p id="t"></p>';
/** Runs a marked press through to a yes. */
async function approve(page, step = press('Go')) {
  await begin(page, step);
  await question(page);
  await answer(page, true);
  return result(page);
}
const extension = hooks => `htmx.registerExtension('other', { ${hooks} });`;

test('§10.3 step 6 the request is compared before it is sent: method, address and body', async t => {
  const edits = [
    extension('htmx_before_request: (el, { ctx }) => { ctx.request.body.set("a", "2"); }'),
    extension('htmx_before_request: (el, { ctx }) => { ctx.request.body = "a=2"; }'),
    extension('htmx_before_request: (el, { ctx }) => { ctx.request.action = "/evil"; }'),
    extension('htmx_before_request: (el, { ctx }) => { ctx.request.method = "PUT"; }'),
    'document.addEventListener("htmx:before:request", e => e.detail.ctx.request.body.append("b", "3"));',
    'document.addEventListener("htmx:before:request", e => { e.stopPropagation(); e.detail.ctx.request.body.append("b", "3"); });',
    // On window, after handrail's own listener.
    'addEventListener("htmx:before:request", e => e.detail.ctx.request.body.append("b", "3"));',
    // While the person reads.
    'document.addEventListener("htmx:config:request", e => setTimeout(() => e.detail.ctx.request.body.append("b", "3"), 5));'
  ];
  for (const edit of edits) {
    const page = await openAsking(t, MARKED, { scripts: { '/edit.js': edit } });
    await begin(page, press('Go'));
    await question(page);
    await pause(page, 20);
    await answer(page, true);
    assert.equal(codeOf(await result(page)), 'changed/not-done', edit);
    assert.deepEqual(await settled(page), [], edit);
  }
});

test('§10.3 step 6 an edit that another extension makes for fetch itself is compared too', async t => {
  const page = await openAsking(t, MARKED, { scripts: { '/edit.js': extension(
    'htmx_before_request: (el, { ctx }) => { ctx.fetch = window.fetch.bind(window); ctx.request.body.set("a", "2"); }') } });
  assert.equal(codeOf(await approve(page)), 'changed/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§10.3 step 6 allow\'s permission is for the request it saw', async t => {
  const page = await open(t, '<button hx-post="/x" hx-vals=\'{"a": "1"}\'>Go</button>', { scripts: { '/rule.js': 'htmx.handrail.use({ allow: () => true });',
    '/edit.js': extension('htmx_before_request: (el, { ctx }) => { ctx.request.body.set("a", "2"); }') } });
  assert.equal(codeOf(await act(page, press('Go'))), 'changed/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§10.3 a multipart body is shown, compared and sent', async t => {
  const markup = '<form aria-label="F" hx-post="/x" enctype="multipart/form-data" hx-handrail:confirm="Sends."><label>Note <input name="n" value="hi"></label><button>Go</button></form>';
  let page = await openAsking(t, markup);
  await begin(page, press('Go'));
  assert.deepEqual((await question(page)).entries, [{ label: 'Note', name: 'n', value: 'hi' }]);
  await answer(page, true);
  assertOk(await result(page), ['POST /x 204']);
  assert.match(sent()[0], /name="n"\s+hi/);
  page = await openAsking(t, markup, { scripts: { '/edit.js': extension('htmx_before_request: (el, { ctx }) => { ctx.request.body.set("n", "bye"); }') } });
  assert.equal(codeOf(await approve(page)), 'changed/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§10.3 step 5 another extension hides a hook, or clears the question: nothing unapproved goes out', async t => {
  // Registered before handrail, so that it can keep its hooks from running (§4.2).
  const hides = [
    ['htmx_confirm: (el, d) => { setTimeout(() => d.issueRequest()); return false; }', 'refused/not-done'],
    ['htmx_confirm: () => { throw new Error("broken"); }', null]
  ];
  for (const [hooks, code] of hides) {
    const page = await open(t, MARKED, { handrail: false, allow: /broken/, scripts: { '/first.js': extension(hooks), '/client.js': join(), '/ask.js': ASK } });
    const done = await act(page, press('Go'));
    if (code) assert.equal(codeOf(done), code);
    else assert.equal(done.ok, false);
    assert.deepEqual(await settled(page), [], hooks);
  }
  const page = await openAsking(t, MARKED, { scripts: { '/clear.js': 'document.addEventListener("htmx:config:request", e => { e.detail.ctx.confirm = null; });' } });
  assert.equal(codeOf(await act(page, press('Go'))), 'refused/not-done');
  assert.deepEqual(await settled(page), []);
});

test('§10.3 a question that a listener adds is asked through the handler, not window.confirm', async t => {
  const page = await openAsking(t, '<button hx-post="/x">Go</button>', { scripts: {
    '/add.js': 'window.native = 0; window.confirm = () => { native += 1; return true; }; document.addEventListener("htmx:config:request", e => { e.detail.ctx.confirm = "Added?"; });' } });
  await begin(page, press('Go'));
  assert.equal((await question(page)).sentence, 'Added?');
  await answer(page, false);
  assert.equal(codeOf(await result(page)), 'declined/not-done');
  assert.deepEqual([await page.evaluate(() => window.native), await settled(page)], [0, []]);
});

test('§4.2, §10.3 something of handrail\'s own that throws fails closed, and the queue goes on', async t => {
  // Each replaces a function of the client with one that throws when it meets this page's marked button.
  for (const name of ['coverOf', 'bodyPrint', 'subjectOf', 'placeOf', 'holdField', 'describeEntries', 'describeRequest', 'askRule', 'askPerson']) {
    const broken = join([{ name: '98-break.js', text: `
      const original = ${name};
      ${name} = (...args) => { if (window.breaking && inFlight.size) throw new Error('broken'); return original(...args); };` }]);
    const page = await open(t, `${MARKED}<button hx-post="/y">Next</button>`, { handrail: false, allow: /broken/, config: '{"handrail": {"timeout": 1500}}',
      scripts: { '/broken.js': broken, '/ask.js': ASK.replace('asked.push(subject);', 'asked.push(subject); resolve(false);') } });
    await page.evaluate(() => { window.breaking = true; });
    const done = await act(page, press('Go'));
    assert.equal(done.ok, false, name);
    assert.deepEqual(await settled(page), [], name);
    await page.evaluate(() => { window.breaking = false; });
    assertOk(await act(page, press('Next')));
    assert.deepEqual((await settled(page)), ['POST /y'], `${name}: the next call runs`);
  }
});
