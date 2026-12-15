// What the client lets go of: a caller's signal, a question that a page from the back/forward cache left, the
// refs of twins that have gone, and an expect too long to check (§5.5, §7.3, §9.6).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open } from './helpers.mjs';
import { act, openAsking, pause, ready } from './acting.mjs';

test('§7.3 an expect takes at most 1,000 values too, and checks that many without freezing the page', async t => {
  const page = await open(t, `<select multiple aria-label="Pick">${Array.from({ length: 1000 }, (_, i) => `<option value="o${i}" selected>O${i}</option>`).join('')}</select>`);
  const expect = count => page.evaluate(async count => {
    const from = performance.now();
    const done = await htmx.handrail.act({ steps: [{ do: 'expect', label: 'Pick', value: Array.from({ length: count }, (_, i) => `o${count - 1 - i}`) }] });
    return [done.error?.code ?? 'ok', performance.now() - from];
  }, count);
  assert.equal((await expect(1001))[0], 'invalid');
  const [code, ms] = await expect(1000);
  assert.ok(code === 'ok' && ms < 400, `${code} in ${ms} ms`);
});

test('§9.6 pageshow with persisted forgets the page\'s own question too, and only then', async t => {
  const page = await openAsking(t, '<button id="own" hx-post="/own" hx-confirm="Sure?" hx-swap="none">Own</button><button type="button">Ping</button>',
    { scripts: ready('own.addEventListener("htmx:confirm", e => e.preventDefault());') });
  await page.click('#own');
  await pause(page, 50);
  const ping = async () => (await act(page, { do: 'expect', label: 'Ping' })).error?.code ?? 'ok';
  assert.equal(await ping(), 'busy');
  await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
  assert.equal(await ping(), 'ok');
});

test('§7.3 a call keeps no listener on the caller\'s signal once it has ended', async t => {
  const page = await open(t, '<button type="button">Ping</button>');
  const live = await page.evaluate(async () => {
    // Counts the abort listeners on the signals that the client makes from the caller's.
    const made = new WeakSet();
    const listening = new Set();
    const { any } = AbortSignal;
    AbortSignal.any = signals => { const one = any.call(AbortSignal, signals); made.add(one); return one; };
    const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
    EventTarget.prototype.addEventListener = function (type, fn, options) {
      if (made.has(this) && type === 'abort') listening.add(fn);
      return add.call(this, type, fn, options);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, options) {
      if (made.has(this) && type === 'abort') listening.delete(fn);
      return remove.call(this, type, fn, options);
    };
    const { signal } = new AbortController();
    for (let n = 0; n < 20; n++) await htmx.handrail.act({ steps: [{ do: 'expect', label: 'Ping' }] }, { signal });
    return listening.size;
  });
  assert.equal(live, 0);
});

test('§5.5 the ref of a twin whose element has gone for good is forgotten, though its print is on the page', async t => {
  const page = await open(t, '<div id="box"></div>', { exposed: true });
  const swaps = twin => page.evaluate(twin => {
    for (let n = 0; n < 300; n++) {
      document.querySelector('#box').innerHTML = twin ? '<button>Go</button><button>Go</button>' : `<button>A${n}</button><button>B${n}</button>`;
      htmx.handrail.snapshot();
    }
  }, twin);
  const cdp = await page.context().newCDPSession(page);
  for (const twin of [true, false]) {
    await swaps(twin);
    await cdp.send('HeapProfiler.collectGarbage');
    const refs = await page.evaluate(() => { htmx.handrail.snapshot(); return htmx.handrail.internals.countRefs(); });
    assert.ok(twin ? refs < 20 : refs >= 600, `${refs} refs after ${twin ? 'twins' : 'others'}`);
  }
});
