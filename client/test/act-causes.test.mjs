// Rules that only show in a corner: which step is behind an event, and what a page's own settings can't break.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks, open, snapshot } from './helpers.mjs';
import { act, answer, assertOk, openAsking, pause, press, question, ready, settled } from './acting.mjs';

const GO = '<button type="button" id="go">Go</button>';

test('§9.6 pageshow with persisted: a late request that is held is dropped too', async t => {
  const page = await openAsking(t, `${GO}<p id="d" hx-post="/x" hx-trigger="boom" hx-confirm="Sure?">d</p>`, { scripts: ready('go.onclick = () => setTimeout(() => htmx.trigger(d, "boom"), 30);') });
  assertOk(await act(page, press('Go')));
  await question(page);
  await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
  await answer(page, true);
  assert.deepEqual([await settled(page), await page.evaluate(() => window.withdrawn)], [[], 1]);
});

test('§9.1 close and toggle are the step\'s also when the element has been removed by then', async t => {
  const page = await open(t, `${GO}<dialog id="d" open>x</dialog><details id="e">y</details>`,
    { scripts: ready('const send = path => () => htmx.ajax("POST", path, { swap: "none" }); d.onclose = send("/d"); e.ontoggle = send("/e"); go.onclick = () => { d.close(); d.remove(); e.open = true; e.remove(); };') });
  const done = await act(page, press('Go'));
  assertOk(done);
  assert.deepEqual([done.steps[0].requests.map(({ path }) => path).sort(), (await settled(page)).sort(), marks().slice(0, 2)], [['/d', '/e'], ['POST /d', 'POST /e'], ['agent', 'agent']]);
});

test('§9.1 when several steps could be behind a request, one from a browser\'s agent wins', async t => {
  const never = () => ({ body: new Promise(() => {}) });
  const page = await open(t, '<button hx-post="/a" hx-target="#o">A</button><button hx-post="/b" hx-target="#o">B</button><p id="o"></p><p id="d" hx-post="/d" hx-swap="none" hx-trigger="boom"></p>',
    { exposed: true, routes: { '/a': never, '/b': never }, config: '{"handrail":{"timeout":150}}', scripts: { '/rule.js': 'window.vias = []; htmx.handrail.use({ allow: ({ via, request }) => { if (request) vias.push(via + request.path); return true; } });' } });
  await page.evaluate(async () => {
    await htmx.handrail.internals.actAs('webmcp', { steps: [{ do: 'press', label: 'A' }] });
    await htmx.handrail.act({ steps: [{ do: 'press', label: 'B' }] });
    htmx.trigger(d, 'boom');
  });
  await pause(page, 30);
  assert.deepEqual(await page.evaluate(() => vias), ['webmcp/a', 'page/b', 'webmcp/d']);
});

test('§9.2 which triggers hear a step: those are asked about, or refused, before anything is dispatched', async t => {
  const button = '<button type="button" class="y">Go</button>';
  const details = '<details><summary>Go</summary>x</details>';
  const unfold = { do: 'open', label: 'Go', kind: 'details' };
  const cases = [['click', true], ['click from:self', false], ['click from:outside', false], ['click from:window', true], ['click target:.x', false], ['click target:.y', true],
    ['change', false], ['click[true]', true], ['click[true\n]', true], ['toggle', false, details, unfold], ['toggle capture', true, details, unfold]];
  for (const [trigger, isHeard, inner = button, step = press('Go', { kind: 'button' })] of cases) {
    const page = await open(t, `<div hx-post="/x" hx-swap="none" hx-confirm="Sure?" hx-trigger="${trigger}">${inner}</div>`, { scripts: ready('window.clicks = 0; addEventListener("click", () => { clicks += 1; }, true);') });
    const { error } = await act(page, step);
    assert.deepEqual([error?.code, await page.evaluate(() => clicks)], isHeard ? ['needs-person', 0] : [undefined, 1], trigger);
    assert.deepEqual(await settled(page), [], trigger);
  }
});

test('§4.4 a setting that isn\'t a finite number above 0 is the default', async t => {
  const page = await open(t, `<button hx-post="/x" hx-swap="none">Go</button>${'<button>b</button>'.repeat(100)}`, { routes: { '/x': async () => { await new Promise(done => setTimeout(done, 60)); return ''; } } });
  for (const bad of ['Infinity', 'NaN', '-1', '0', '"5"', 'null']) {
    await page.evaluate(`htmx.config.handrail = { timeout: ${bad}, limit: ${bad} }`);
    assertOk(await act(page, press('Go')));
    assert.equal((await snapshot(page)).controls.length, 100, bad);
  }
});

test('§8.1 pressing doesn\'t move the focus', async t => {
  const page = await open(t, '<input id="i"><button>Go</button>');
  await page.focus('#i');
  assertOk(await act(page, press('Go')));
  assert.equal(await page.evaluate(() => document.activeElement.id), 'i');
});
