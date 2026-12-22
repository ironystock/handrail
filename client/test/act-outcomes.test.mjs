import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, sent } from './helpers.mjs';
import { act, assertOk, begin, cancel, codeOf, gate, pause, result, settled, warned } from './acting.mjs';

const GO = '<button hx-post="/x" hx-target="#t">Go</button><p id="t"></p>';
const go = { do: 'press', label: 'Go' };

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
