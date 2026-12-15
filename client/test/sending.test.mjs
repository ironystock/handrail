// What leaves after a yes, and what may not leave at all: the address, a form's target and button, a dialog, a poll and a
// stream (§8.2, §8.5, §9.4, §10.3).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { marks, open, sent } from './helpers.mjs';
import { act, answer, attempt, begin, codeOf, gate, openAsking, pause, press, question, ready, result, settled, warned } from './acting.mjs';

test('§10.3 step 6 a relative address is compared as fetch will resolve it, after the page\'s own address moved', async t => {
  const html = action => `<button hx-post="${action}" hx-swap="none" hx-handrail:confirm="Transfer?">Transfer</button>
    <button id="other" hx-get="/list" hx-push-url="/admin/list" hx-target="#l">List</button><div id="l"></div>`;
  for (const [action, code, lines] of [['transfer', 'changed/not-done', []], ['/transfer', 'ok', ['POST /transfer']]]) {
    const page = await openAsking(t, html(action), { routes: { '/list': '<p>list</p>' } });
    await begin(page, press('Transfer'));
    assert.deepEqual((await question(page)).request, { method: 'POST', path: '/transfer' });
    await page.click('#other'); // a person's own request moves the address
    await page.waitForURL('**/admin/list');
    await answer(page, true);
    assert.equal(codeOf(await result(page)), code, action);
    assert.deepEqual((await settled(page)).filter(line => !line.includes('/list')), lines, action);
  }
  // A <base> that a script adds does the same.
  const page = await openAsking(t, html('transfer'));
  await begin(page, press('Transfer'));
  await question(page);
  await page.evaluate(() => document.head.prepend(Object.assign(document.createElement('base'), { href: '/evil/' })));
  await answer(page, true);
  assert.deepEqual([codeOf(await result(page)), await settled(page)], ['changed/not-done', []]);
});

test('§9.4 a request that was a dialog when it was configured, and isn\'t as it is sent, is refused', async t => {
  const rule = 'window.ruled = 0; htmx.handrail.use({ allow: () => { ruled += 1; return true; }, confirm: () => false });';
  const to = method => `document.addEventListener("htmx:config:request", ({ detail }) => { detail.ctx.request.method = "${method}"; });`;
  for (const mark of ['hx-confirm="Delete?"', 'hx-handrail:confirm="Delete?"']) {
    for (const [method, code] of [['POST', 'refused/not-done'], ['DIALOG', 'ok']]) {
      const page = await open(t, `<button hx-action="/delete" hx-method="dialog" hx-swap="none" ${mark}>Delete</button>`,
        { scripts: { '/rule.js': rule, ...ready(to(method)) } });
      assert.equal(codeOf(await act(page, press('Delete'))), code, mark + method);
      assert.deepEqual([await settled(page), await page.evaluate(() => ruled)], [[], 1], mark + method);
    }
  }
});

const MULTIPART = readFileSync(new URL('../node_modules/htmx.org/dist/ext/hx-multipart.js', import.meta.url), 'utf8');

test('§9.4 a multipart answer that stays open is a stream, as an event stream is: the step doesn\'t wait for its end', async t => {
  for (const type of ['multipart/mixed; boundary=b', 'text/html']) {
    const slow = gate();
    const part = '--b\r\nContent-Type: text/html\r\n\r\n<p>one</p>\r\n';
    const page = await open(t, '<button hx-get="/feed" hx-target="#f">Feed</button><div id="f"></div>', {
      config: '{"handrail":{"timeout":1500}}', scripts: { '/hx-multipart.js': MULTIPART },
      routes: { '/feed': { headers: { 'Content-Type': type }, body: slow.opened.then(() => `${part}--b--\r\n`) } } });
    const done = await act(page, press('Feed'));
    slow.open();
    assert.deepEqual([codeOf(done), warned(done)], type === 'text/html' ? ['timeout/done', []] : ['ok', ['streaming']], type);
  }
});

test('§9.1 a scroll-driven animation that a step starts is linked, though it has no duration in time', async t => {
  const head = '<style>@keyframes k { to { opacity: 1; } } .box { overflow: auto; height: 40px; } .on { animation: k auto linear; animation-timeline: scroll(nearest); }</style>';
  const page = await open(t, `<div id="s" class="box"><div id="b" style="height:400px" hx-post="/anim" hx-trigger="animationstart" hx-swap="none">b</div></div><button type="button" id="go">Go</button>`,
    { head, scripts: { '/rule.js': 'htmx.handrail.use({ allow: s => !s.request });', ...ready('go.onclick = () => { b.classList.add("on"); s.scrollTop = 200; };') } });
  assert.equal(codeOf(await act(page, press('Go'))), 'refused/not-done');
  await pause(page, 250);
  assert.deepEqual(await settled(page), []);
});

test('§8.2 after a yes, a poll that the field\'s form configured during the hold isn\'t sent; a later one is', async t => {
  const page = await openAsking(t, `<form hx-post="/save" hx-trigger="every 1s" hx-swap="none" hx-sync="this:queue all">
    <label>Price <input name="price" value="10" hx-post="/save" hx-trigger="change" hx-swap="none" hx-sync="closest form:queue all" hx-handrail:confirm="Save?"></label></form>`);
  await begin(page, { do: 'set', label: 'Price', value: '999' });
  await question(page);
  await pause(page, 1200);
  await answer(page, true);
  assert.equal(codeOf(await result(page)), 'ok');
  await pause(page, 1100);
  const lines = await settled(page);
  const at = lines.indexOf('POST /save price=999');
  assert.ok(at !== -1 && !lines.slice(at).includes('POST /save price=10'), JSON.stringify(lines));
  assert.ok(lines.lastIndexOf('POST /save price=999') > at, 'a poll after the yes sends the approved value');
});

test('§10.3 a yes for a form with a named button doesn\'t cover form.submit(), which leaves the button out', async t => {
  for (const [button, code, lines] of [['name="dry" value="1"', 'changed/not-done', []], ['', 'ok', ['POST /deploy env=prod']]]) {
    const page = await openAsking(t, `<form id="f" method="post" action="/deploy" hx-handrail:confirm="Deploy?"><input name="env" value="prod" aria-label="Env"><button ${button}>Deploy</button></form>`,
      { scripts: ready('f.addEventListener("submit", e => { e.preventDefault(); f.submit(); });') });
    await attempt(page, press('Deploy'), 100);
    await question(page);
    await page.evaluate(() => { setTimeout(() => window.answer(true)); });
    await pause(page, 400).catch(() => {});
    const done = await page.evaluate(() => JSON.parse(sessionStorage.getItem('done')));
    assert.deepEqual([sent(), codeOf(done)], [lines, code], button);
  }
});

test('§8.5 a form that the browser would submit into another tab or a frame is refused, as such a link is', async t => {
  const form = (attributes, button = '') => `<iframe name="sink"></iframe><form id="f" method="post" action="/pay" ${attributes}><input name="amount" value="10" aria-label="Amount"><button ${button}>Pay</button></form>`;
  for (const html of [form('target="sink" hx-handrail:confirm="Pay?"'), form('', 'formtarget="_blank"'), `<base target="sink">${form('')}`]) {
    const { done, asked, sent: lines } = await attempt(await openAsking(t, html), press('Pay'));
    assert.deepEqual([codeOf(done), asked, lines], ['needs-person/not-done', [], []], html);
  }
  // htmx takes the submit, so the target doesn't count.
  const page = await openAsking(t, form('target="_blank" hx-post="/pay" hx-swap="none"'));
  assert.deepEqual([codeOf(await act(page, press('Pay'))), await settled(page), marks()[0]], ['ok', ['POST /pay amount=10'], 'agent']);
  // A target that a listener sets after the yes is a change.
  const late = await openAsking(t, form('hx-handrail:confirm="Pay?"'), { scripts: ready('f.addEventListener("submit", () => { f.target = "sink"; });') });
  await begin(late, press('Pay'));
  await question(late);
  await answer(late, true);
  assert.deepEqual([codeOf(await result(late)), await settled(late)], ['changed/not-done', []]);
});
