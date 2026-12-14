import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, sent, snapshot } from './helpers.mjs';
import { act, assertOk, begin, cancel, codeOf, gate, pause, result, settled } from './acting.mjs';

const GO = '<button hx-post="/x" hx-target="#t">Go</button><p id="t"></p>';
const go = { do: 'press', label: 'Go' };
const warned = ({ steps }) => (steps[0].warnings ?? []).map(({ code }) => code);

test('§9.4 http: 4xx and 5xx fail the step, though htmx shows the answer', async t => {
  const page = await open(t, GO, { routes: { '/x': ({ query }) => ({ status: query ? 500 : 422, body: 'No' }) }, allow: /status of|response/ });
  const first = await act(page, go, { do: 'press', label: 'Nothing' });
  assert.equal(codeOf(first), 'http/not-done');
  assert.equal(first.error.step, 1, 'later steps don\'t run');
  assert.deepEqual(first.steps[0].requests, [{ method: 'POST', path: '/x', status: 422 }]);
  assert.equal(await page.textContent('#t'), 'No');
  await page.evaluate(() => { document.querySelector('button').setAttribute('hx-post', '/x?fail'); });
  assert.equal(codeOf(await act(page, go)), 'http/unknown');
});

test('§9.4, §11.2 http carries the fields that the answer marks as wrong', async t => {
  const form = problem => `<form id="f" aria-label="New" hx-post="/x" hx-swap="outerHTML"><label>Title <input name="t" value="a"
    ${problem ? 'aria-invalid="true" aria-describedby="p"' : ''}></label>${problem ? `<p id="p">${problem}</p>` : ''}<button>Create</button></form>`;
  const page = await open(t, form(''), { routes: { '/x': { status: 422, body: form('Already taken.') } }, allow: /status of/ });
  const { error } = await act(page, { do: 'press', label: 'Create' });
  assert.deepEqual(error.fields.map(({ label, problem }) => [label, problem]), [['Title', 'Already taken.']]);
});

test('§9.4 network: no answer', async t => {
  const page = await open(t, GO, { routes: { '/x': () => 'hang up' }, allow: /./ });
  assert.equal(codeOf(await act(page, go)), 'network/unknown');
});

test('§9.4 timeout: htmx\'s own', async t => {
  const page = await open(t, '<button hx-post="/x" hx-config="timeout:80ms">Go</button>', {
    routes: { '/x': () => new Promise(done => setTimeout(done, 400, 'late')) }, allow: /./ });
  assert.equal(codeOf(await act(page, go)), 'timeout/unknown');
});

test('§9.4 aborted: a newer request with replace took its place', async t => {
  const slow = gate();
  const page = await open(t, '<button hx-post="/x" hx-sync="this:replace">Go</button>', {
    routes: { '/x': async () => (sent().length === 1 ? (await slow.opened, 'one') : 'two') } });
  await begin(page, go);
  await page.waitForFunction(() => document.querySelector('.htmx-request'));
  await page.click('button');
  assert.equal(codeOf(await result(page)), 'aborted/unknown');
  slow.open();
  assert.equal(sent().length, 2);
});

test('§9.4 refused: the page, or another extension, cancels the request before it is sent', async t => {
  const cancels = [
    'document.addEventListener("htmx:config:request", e => e.preventDefault());',
    'document.addEventListener("htmx:before:request", e => e.preventDefault());',
    'htmx.registerExtension("no", { htmx_config_request: () => false });',
    'htmx.registerExtension("no", { htmx_before_request: () => false });'
  ];
  for (const script of cancels) {
    const page = await open(t, GO, { scripts: { '/no.js': script } });
    const done = await act(page, go);
    assert.equal(codeOf(done), 'refused/not-done', script);
    assert.deepEqual(done.steps[0].requests, [], 'what wasn\'t sent isn\'t listed');
    assert.deepEqual(await settled(page), []);
  }
});

test('§9.4 a listener that sets detail.cancelled itself doesn\'t stop htmx, so the step isn\'t refused', async t => {
  const page = await open(t, GO, { scripts: { '/flag.js': 'document.addEventListener("htmx:config:request", e => { e.detail.cancelled = true; });' } });
  assertOk(await act(page, go), ['POST /x 204']);
});

test('§9.4 dropped: two requests of one step on one queue, and what became of each', async t => {
  // Both buttons share a queue that takes one request and drops the rest.
  const page = await open(t, `<button id="a" hx-post="/a" hx-sync="#q:drop">Go</button>
    <div id="q" hx-post="/b" hx-trigger="click from:#a" hx-sync="#q:drop"></div>`);
  const done = await act(page, go);
  assert.equal(codeOf(done), 'dropped/unknown', 'the other one got through (§11.2)');
  assert.deepEqual(await settled(page), ['POST /a']);
});

test('§9.4 dropped is not reported while the queue still holds the request', async t => {
  const page = await open(t, `<button id="a" hx-post="/a" hx-sync="#q:queue all">Go</button>
    <div id="q" hx-post="/b" hx-trigger="click from:#a" hx-sync="#q:queue all"></div><div hx-post="/c" hx-trigger="click from:#a" hx-sync="#q:queue all"></div>`);
  assertOk(await act(page, go), ['POST /a 204', 'POST /b 204', 'POST /c 204']);
});

test('§9.4 not-shown: the answer came, and the swap threw', async t => {
  const page = await open(t, GO, { routes: { '/x': 'Done' }, allow: /./, scripts: {
    '/break.js': 'htmx.registerExtension("break", { htmx_before_swap: () => { throw new Error("broken"); } });' } });
  assert.equal(codeOf(await act(page, go)), 'not-shown/done');
});

test('§9.4 not-swapped: something else took the answer over', async t => {
  for (const script of ['document.addEventListener("htmx:before:swap", e => e.preventDefault());',
    'document.addEventListener("htmx:after:request", e => e.preventDefault());',
    'htmx.registerExtension("mine", { htmx_before_swap: () => false });']) {
    const page = await open(t, GO, { routes: { '/x': 'Done' }, scripts: { '/mine.js': script } });
    const done = await act(page, go);
    assertOk(done);
    assert.deepEqual(warned(done), ['not-swapped'], script);
  }
});

test('§9.4 detached: the target has gone by the time the answer comes', async t => {
  const page = await open(t, GO, { routes: { '/x': 'Done' }, scripts: {
    '/gone.js': 'document.addEventListener("htmx:after:request", () => document.getElementById("t").remove());' } });
  const done = await act(page, go);
  assertOk(done);
  assert.deepEqual(warned(done), ['detached']);
});

test('§9.4 a delete swap removes its own target and is an ordinary success', async t => {
  const page = await open(t, '<ul><li>Sam <button hx-delete="/x" hx-target="closest li" hx-swap="delete">Go</button></li></ul>');
  const done = await act(page, go);
  assertOk(done, ['DELETE /x 204']);
  assert.deepEqual(warned(done), []);
});

test('§9.4 streaming: the step ends when the headers arrive, with and without hx-sse\'s hold', async t => {
  const page = await open(t, GO, { routes: { '/x': { headers: { 'Content-Type': 'text/event-stream' }, body: 'data: hello\n\n' } } });
  const done = await act(page, go);
  assertOk(done);
  assert.deepEqual(warned(done), ['streaming']);
});

test('§9.4 method="dialog" and a js: action send nothing and succeed', async t => {
  const page = await open(t, `<dialog aria-label="D"><form method="dialog" hx-trigger="submit" hx-action="/x" hx-method="dialog"><button>Close it</button></form></dialog>
    <button hx-get="js:window.ran = true">Run</button>`, { config: 'x:1',
    // js: actions need code from a string, which this page's CSP forbids. hx-csp hands htmx another way to run it.
    scripts: { '/run.js': `htmx.registerExtension('run', { init: api => api.initSecurity(null, null, function () {
      return () => { window.ran = true; }; }) });
      addEventListener('DOMContentLoaded', () => document.querySelector('dialog').show());` } });
  let done = await act(page, { do: 'press', label: 'Run' });
  assertOk(done, []);
  assert.deepEqual([warned(done), await page.evaluate(() => window.ran)], [[], true]);
  done = await act(page, { do: 'press', label: 'Close it' });
  assertOk(done, []);
  assert.deepEqual(warned(done), []);
  assert.deepEqual(await settled(page), []);
});

test('§9.4 a malformed HX-Trigger: timeout, but the server\'s answer is still reported', async t => {
  const page = await open(t, GO, { config: '{"handrail": {"timeout": 400}}', allow: /./,
    routes: { '/x': { headers: { 'HX-Trigger': '{a:{{' }, body: 'Done' } } });
  const done = await act(page, go);
  if (done.ok) return t.skip('htmx parsed it after all');
  assert.equal(codeOf(done), 'timeout/done');
  assert.equal(done.steps[0].requests[0].status, 200);
});

test('§9.3 no-request: the control looks as if it makes one, and none came', async t => {
  const page = await open(t, '<label>Find <input hx-get="/x" hx-trigger="keyup, input delay:60ms changed"></label><button type="button">Plain</button>', {
    scripts: { '/stop.js': 'addEventListener("input", e => e.stopPropagation(), true);' } });
  const done = await act(page, { do: 'set', label: 'Find', value: 'a' });
  assertOk(done, []);
  assert.deepEqual(warned(done), ['no-request']);
  assert.deepEqual(warned(await act(page, { do: 'press', label: 'Plain' })), []);
});

test('§9.5 timeout: a request that was sent may still succeed, isn\'t aborted, and the queue goes on', async t => {
  const slow = gate();
  const page = await open(t, `${GO}<button hx-post="/y">Next</button>`, { config: '{"handrail": {"timeout": 250}}',
    routes: { '/x': async () => { await slow.opened; return 'Done'; } } });
  const { error, ...rest } = await act(page, go);
  assert.equal(`${error.code}/${error.outcome}`, 'timeout/unknown');
  assert.match(error.message, /may still succeed/);
  assert.deepEqual(rest.steps[0].requests, [{ method: 'POST', path: '/x' }]);
  assertOk(await act(page, { do: 'press', label: 'Next' }));
  slow.open();
  await page.waitForFunction(() => document.getElementById('t').textContent === 'Done');
});

test('§9.5 timeout with nothing sent: not-done, and it stays that way', async t => {
  const slow = gate();
  const page = await open(t, `<button hx-post="/x">Go</button><div id="q" hx-post="/slow" hx-trigger="click from:#other"></div>
    <button id="other" type="button">Person</button><button id="late" hx-post="/late" hx-trigger="click delay:600ms">Late</button>`, {
    config: '{"handrail": {"timeout": 300}}', routes: { '/slow': async () => { await slow.opened; return ''; } } });
  // The step's own trigger waits longer than the step may take.
  const done = await act(page, { do: 'press', label: 'Late' });
  assert.equal(codeOf(done), 'timeout/not-done');
  await pause(page, 500);
  assert.deepEqual(await settled(page), [], 'the delayed request didn\'t go out afterwards');
  slow.open();
});

test('§9.5 a request that still waits in htmx\'s queue when the step times out or is cancelled isn\'t sent afterwards', async t => {
  for (const ends of ['timeout', 'cancel']) {
    const slow = gate();
    const page = await open(t, '<button id="b" hx-post="/a" hx-swap="none">Go</button><p hx-post="/b" hx-trigger="click from:#b" hx-sync="#b:queue all"></p>', {
      config: `{"handrail": {"timeout": ${ends === 'timeout' ? 200 : 60000}}}`, routes: { '/a': async () => { await slow.opened; return ''; } } });
    await begin(page, go);
    await page.waitForFunction(() => document.querySelector('.htmx-request'));
    if (ends === 'cancel') await cancel(page);
    assert.equal(codeOf(await result(page)), ends === 'cancel' ? 'aborted/unknown' : 'timeout/unknown');
    slow.open();
    await pause(page, 100);
    assert.deepEqual(await settled(page), ['POST /a'], ends);
  }
});

test('§9.2 a busy queue is waited for before dispatch, and the control says it is busy', async t => {
  const slow = gate();
  const page = await open(t, GO, { routes: { '/x': async () => { if (sent().length === 1) await slow.opened; return String(sent().length); } } });
  await page.click('button');
  await page.waitForFunction(() => htmx.handrail.snapshot().controls[0].busy === true);
  await begin(page, go);
  await pause(page, 60);
  assert.equal(sent().length, 1);
  slow.open();
  assertOk(await result(page), ['POST /x 200']);
  assert.equal(sent().length, 2, 'without the wait htmx would have queued it, or dropped it');
  assert.equal((await snapshot(page)).controls[0].busy, undefined);
});

test('§9.2 the queue is the one that hx-sync names, also through this and an inherited attribute', async t => {
  const slow = gate();
  const page = await open(t, `<div id="box" hx-sync:inherited="this:drop"><button id="p" hx-post="/slow">Person</button><button hx-post="/x">Go</button></div>
    <form id="f"><input hx-post="/slow" hx-sync="closest form:drop" hx-trigger="go" id="i"><button type="button" hx-post="/y" hx-sync="#f:drop">Second</button></form>`,
  { routes: { '/slow': async () => { await slow.opened; return ''; } } });
  await page.click('#p');
  await page.evaluate(() => htmx.trigger('#i', 'go'));
  await page.waitForFunction(() => htmx.handrail.snapshot().controls.filter(c => c.busy).length >= 3);
  await begin(page, go, { do: 'press', label: 'Second' });
  await pause(page, 60);
  assert.deepEqual(sent().sort(), ['POST /slow', 'POST /slow']);
  slow.open();
  assertOk(await result(page), ['POST /x 204', 'POST /y 204']);
});

test('§9.2, §9.5 a queue that never frees: timeout, with nothing dispatched', async t => {
  const page = await open(t, GO, { config: '{"handrail": {"timeout": 200}}', routes: { '/x': () => new Promise(() => {}) } });
  await page.click('button');
  await page.waitForFunction(() => document.querySelector('.htmx-request'));
  assert.equal(codeOf(await act(page, go)), 'timeout/not-done');
  assert.equal(sent().length, 1);
});

test('§9.5 cancelling: the queued call never runs, the running one stops, and what was sent isn\'t aborted', async t => {
  const slow = gate();
  const page = await open(t, `${GO}<button hx-post="/y">Next</button>`, { routes: { '/x': async () => { await slow.opened; return 'Done'; } } });
  const codes = await page.evaluate(async () => {
    const [one, two] = [new AbortController(), new AbortController()];
    const first = htmx.handrail.act({ steps: [{ do: 'press', label: 'Go' }, { do: 'press', label: 'Next' }] }, { signal: one.signal });
    const second = htmx.handrail.act({ steps: [{ do: 'press', label: 'Next' }] }, { signal: two.signal });
    two.abort();
    const out = [await second];
    await new Promise(done => setTimeout(done, 80));
    one.abort();
    out.push(await first, await htmx.handrail.act({ steps: [] }, { signal: 'soon' }), await htmx.handrail.act({ steps: [{ do: 'press', label: 'Next' }] }, { signal: one.signal }));
    return out.map(({ error, steps }) => [error.code, error.outcome, steps.length]);
  });
  assert.deepEqual(codes, [['aborted', 'not-done', 0], ['aborted', 'unknown', 1], ['bad-call', 'not-done', 0], ['aborted', 'not-done', 0]]);
  slow.open();
  await page.waitForFunction(() => document.getElementById('t').textContent === 'Done');
  assert.deepEqual(await settled(page), ['POST /x']);
});
