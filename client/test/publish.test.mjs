// Publishing (§13), against a stand-in document.modelContext. None of it is a browser's support for WebMCP.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, assertOk, press } from './acting.mjs';
import { listed, openPublishing, publish } from './webmcp.mjs';

const GO = '<button hx-post="/x">Go</button>';
const NAMES = ['handrail_snapshot', 'handrail_query', 'handrail_act'];
const registered = page => page.evaluate(() => window.standIn.registered);

test('§13.1 nothing is registered by loading, reading, acting, tools or call', async t => {
  const page = await openPublishing(t, GO);
  assertOk(await act(page, press('Go')));
  await page.evaluate(async () => {
    const { handrail } = htmx;
    handrail.snapshot();
    handrail.query({ text: 'Go' });
    handrail.tools.map(({ name }) => name);
    await handrail.call('handrail_snapshot');
    await handrail.call('handrail_act', { steps: [{ do: 'press', label: 'Go' }] });
  });
  assert.deepEqual([await registered(page), await listed(page)], [0, []]);
});

test('§13.1 allow must be a function, before anything else; without document.modelContext nothing changes', async t => {
  const tries = ['', 'allow: 1', 'allow: () => true, ruleApproval: true', 'allow: () => true, page: "yes"', 'allow: () => true, named: 0'];
  for (const setup of [{ absent: true }, { bare: true }]) {
    const page = await openPublishing(t, GO, setup);
    for (const options of tries) {
      const said = await page.evaluate(`htmx.handrail.publish({ ${options} }).then(() => 'resolved', error => error.name)`);
      assert.equal(said, 'TypeError', options);
    }
    assert.equal(await page.evaluate(() => htmx.handrail.publish().catch(error => error.name)), 'TypeError');
    // Twice, because nothing was published the first time.
    for (const time of [1, 2]) assert.deepEqual(await publish(page), { supported: false }, `${time}`);
    assertOk(await act(page, press('Go')));
  }
});

test('§13.2, §13.3 the three tools, all at once, with their hints and their §7 definitions unchanged', async t => {
  const page = await openPublishing(t, GO, { wait: true });
  assert.deepEqual(await publish(page), { supported: true, tools: NAMES, unpublish: 'function' });
  const tools = await page.evaluate(() => htmx.handrail.tools);
  assert.deepEqual(tools.map(tool => Object.keys(tool)), NAMES.map(() => ['name', 'description', 'inputSchema']), 'tools is untouched');
  const hints = (readOnlyHint, consequentialHint) => ({ readOnlyHint, untrustedContentHint: true, consequentialHint });
  assert.deepEqual(await listed(page), tools.map((tool, i) => ({ ...tool, annotations: hints(i < 2, i === 2) })));
  // waitForToolsUntil was given the registration, and it can't reject.
  assert.deepEqual(await page.evaluate(async () => [standIn.waited.length, standIn.waited[0] instanceof Promise,
    (await standIn.waited[0]).map(({ status }) => status)]), [1, true, ['fulfilled', 'fulfilled', 'fulfilled']]);
  await page.evaluate(() => window.published.unpublish());
  assert.deepEqual(await listed(page), []);
  assert.deepEqual(await publish(page, 'return true;', 'page: false, named: true'), { supported: true, tools: [], unpublish: 'function' });
  assert.deepEqual([await registered(page), await listed(page)], [3, []]);
});

test('§13.1 a second publish rejects, also while the first registers; unpublish lets a new one in, and only once', async t => {
  const page = await openPublishing(t, GO, { hold: true });
  await page.evaluate(() => { window.first = htmx.handrail.publish({ allow: () => true }); });
  assert.match(await publish(page), /^InvalidStateError: .*already published/);
  await page.evaluate(() => window.standIn.release());
  assert.deepEqual(await page.evaluate(async () => (await window.first).tools), NAMES);
  assert.match(await publish(page), /^InvalidStateError/);
  await page.evaluate(async () => (await window.first).unpublish());
  assert.deepEqual(await listed(page), []);
  assert.equal((await publish(page)).supported, true);
  await page.evaluate(async () => (await window.first).unpublish()); // the old one's unpublish withdraws nothing now
  assert.match(await publish(page), /^InvalidStateError/);
  assert.deepEqual((await listed(page)).map(({ name }) => name), NAMES);
});

test('§13.2 a taken name rejects, naming the tool, and leaves none of ours', async t => {
  const page = await openPublishing(t, GO, { taken: ['handrail_query'], wait: true });
  for (const time of [1, 2]) { // the failure published nothing, so the second try isn't "already published"
    assert.match(await publish(page), /^Error: .*handrail_query.*taken/, `${time}`);
    assert.deepEqual((await listed(page)).map(({ name, description }) => [name, description]), [['handrail_query', 'Theirs.']]);
  }
  assert.deepEqual(await page.evaluate(async () => (await standIn.waited[0]).map(({ status }) => status)), ['fulfilled', 'rejected', 'fulfilled']);
  assertOk(await act(page, press('Go')));
});

const TOOL = '<button hx-post="/x" hx-handrail:tool="go" hx-handrail:description="Go.">Go</button>';

test('§13.1, §13.2 publish resolves once the named tools are registered too, and a failed one registers none of them', async t => {
  let page = await openPublishing(t, TOOL, { hold: true });
  await page.evaluate(() => {
    window.done = false;
    window.first = htmx.handrail.publish({ allow: () => true, page: false }).then(given => { window.done = true; return given; });
  });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(await page.evaluate(() => window.done), false, 'named: true and page: false still waits');
  await page.evaluate(() => window.standIn.release());
  assert.deepEqual([(await page.evaluate(() => window.first)).tools, (await listed(page)).map(({ name }) => name)], [[], ['go']]);
  page = await openPublishing(t, TOOL, { taken: ['handrail_query'] });
  assert.match(await publish(page), /^Error: .*handrail_query/);
  assert.deepEqual([await registered(page), (await listed(page)).map(({ name }) => name)], [3, ['handrail_query']], 'go was never registered');
});

test('§13.1 whatever throws in publish withdraws all of it, so the next publish can begin', async t => {
  const page = await openPublishing(t, TOOL, { wait: true });
  await page.evaluate(() => {
    const context = document.modelContext;
    const wait = context.waitForToolsUntil;
    let isBroken = true;
    Object.defineProperty(context, 'waitForToolsUntil', { configurable: true, get() {
      if (!isBroken) return wait;
      isBroken = false;
      throw new Error('broke once');
    } });
  });
  assert.equal(await publish(page), 'Error: broke once');
  assert.deepEqual(await listed(page), []);
  assert.deepEqual((await publish(page)).tools, NAMES);
  await page.waitForFunction(() => window.standIn.tools.has('go'));
});

test('§10.4 each rule of a call through WebMCP gets options of its own: the page\'s can\'t hand the other a signal', async t => {
  const page = await openPublishing(t, TOOL);
  await page.evaluate(() => {
    window.told = [];
    htmx.handrail.use({ allow: (about, options) => new Promise(resolve => {
      options.signal = { aborted: false };
      window.permit = () => resolve(true);
    }) });
  });
  await publish(page, 'told.push(signal instanceof AbortSignal); return true;');
  await page.waitForFunction(() => window.standIn.tools.has('go'));
  const code = await page.evaluate(async () => {
    const stopper = new AbortController();
    const pending = document.modelContext.executeTool('go', {}, { signal: stopper.signal }).then(JSON.parse);
    await new Promise(resolve => { const wait = () => (window.permit ? resolve() : setTimeout(wait, 5)); wait(); });
    stopper.abort();
    window.permit();
    const { ok, error } = await pending;
    return ok ? 'ok' : `${error.code}/${error.outcome}`;
  });
  assert.deepEqual([code, await page.evaluate(() => window.told)], ['aborted/not-done', []]);
});
