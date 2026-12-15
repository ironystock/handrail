// What follows from a step later: the hash, scrolling, transitions, timers, and triggers that wait (§9.1).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks, open, requests } from './helpers.mjs';
import { act, answer, assertOk, attempt, begin, codeOf, openAsking, pause, press, question, ready, result, settled } from './acting.mjs';

const follow = { do: 'follow', label: 'Go' };
const FALL = '<style>#d{opacity:0;transition:opacity 60ms} details[open]+#d{opacity:1}</style><details><summary>Go</summary><div>x</div></details>';
const SPIN = '<style>@keyframes k{to{opacity:1}} details[open]+#d{animation:k 60ms}</style><details><summary>Go</summary><div>x</div></details>';
const TALL = '<div style="height:3000px"></div>';
/** [trigger, markup before the owner, step, markup after]. Each makes the owner's event come after the dispatch. */
const LATE = [
  ['hashchange from:window', '<a href="#delete">Go</a>', follow],
  ['popstate from:window', '<a href="#delete">Go</a>', follow],
  ['hashchange from:window delay:80ms', '<a href="#delete">Go</a>', follow],
  ['scroll from:window once', `<a href="#b">Go</a>${TALL}<p id="b">b</p>`, follow, TALL],
  ['scrollend from:document once', `<a href="#b">Go</a>${TALL}<p id="b">b</p>`, follow, TALL],
  ['transitionend', FALL, { do: 'open', label: 'Go' }],
  ['animationend', SPIN, { do: 'open', label: 'Go' }]
];

test('§9.1 other late events: the request is the step\'s, so a mark or hx-confirm on its owner asks', async t => {
  for (const [trigger, before, step, after = ''] of LATE) {
    for (const mark of ['hx-handrail:confirm="Really?"', 'hx-confirm="Really?"']) {
      const page = await openAsking(t, `${before}<div id="d" hx-post="/danger" hx-swap="none" hx-trigger="${trigger}" ${mark}>d</div>${after}`,
        { scripts: { '/native.js': 'window.native = 0; window.confirm = () => { native += 1; return true; };' } });
      await begin(page, step);
      assert.equal((await question(page)).sentence, 'Really?', trigger);
      await answer(page, false);
      assert.equal(codeOf(await result(page)), 'declined/not-done', trigger);
      await pause(page, 150);
      assert.deepEqual([await settled(page), await page.evaluate(() => native)], [[], 0], trigger);
    }
  }
});

test('§9.1 … and an allow rule is asked about it, also when nothing is marked', async t => {
  for (const [trigger, before, step, after = ''] of LATE) {
    const page = await open(t, `${before}<div id="d" hx-post="/danger" hx-swap="none" hx-trigger="${trigger}">d</div>${after}`,
      { scripts: { '/rule.js': 'htmx.handrail.use({ allow: ({ request }) => !request });' } });
    assert.equal(codeOf(await act(page, step)), 'refused/not-done', trigger);
    await pause(page, 150);
    assert.deepEqual(await settled(page), [], trigger);
  }
});

test('§9.1 … and what a page script does on a transition is the step\'s, though nothing is triggered by one', async t => {
  // Longer than rule 5 reaches, so only the transition itself shows whose doing it is.
  const slow = `${FALL.replace('60ms', '1500ms')}<div id="d">d</div>`;
  const click = 'd.addEventListener("transitionend", () => b.click());';
  let page = await openAsking(t, `${slow}<button id="b" hx-post="/danger" hx-swap="none" hx-handrail:confirm="Really?">Danger</button>`, { scripts: ready(`${click} d.addEventListener("transitionend", () => { window.isOver = true; });`) });
  assertOk(await act(page, { do: 'open', label: 'Go' }));
  await page.waitForFunction(() => window.isOver);
  assert.deepEqual([await settled(page), await page.evaluate(() => asked.map(({ sentence }) => sentence))], [[], ['Really?']]);
  page = await open(t, `${slow}<form action="/danger" method="post"><button id="b">Send</button></form>`, { scripts: {
    ...ready(`${click} document.addEventListener("htmx:handrail:late", ({ detail }) => { window.late = detail; });`), '/rule.js': 'htmx.handrail.use({ allow: ({ request }) => !request });' } });
  assertOk(await act(page, { do: 'open', label: 'Go' }));
  await page.waitForFunction(() => window.late, null, { timeout: 5000 });
  assert.deepEqual([await page.evaluate(() => [late.code, late.request]), await settled(page)], [['needs-person', { method: 'POST', path: '/danger' }], []]);
});

const MARKED = 'hx-post="/danger" hx-swap="none" hx-trigger="boom" hx-handrail:confirm="Really?"';
const GO = '<button type="button" id="go">Go</button>';

test('§9.1 rule 5: a marked owner that a script sets off after its own await or timer is asked about, for a second', async t => {
  const ways = ['htmx.trigger(d, "boom")', 'd.dispatchEvent(new Event("boom"))', 'htmx.ajax("POST", "/danger", { source: d, swap: "none" })', 'd.click()'];
  for (const way of ways) {
    const page = await openAsking(t, `${GO}<div id="d" ${MARKED.replace('boom', 'boom, click')}>d</div>`, { scripts: ready(`go.onclick = () => setTimeout(() => ${way}, 250);`) });
    assertOk(await act(page, press('Go')));
    assert.equal((await question(page)).sentence, 'Really?', way);
    await answer(page, false);
    await pause(page, 30);
    assert.deepEqual(await settled(page), [], way);
  }
  const page = await openAsking(t, `${GO}<div id="d" ${MARKED}>d</div><p id="p" hx-post="/free" hx-trigger="boom">p</p>`,
    { scripts: ready('go.onclick = () => { setTimeout(() => htmx.trigger(p, "boom"), 50); setTimeout(() => htmx.trigger(d, "boom"), 1200); };') });
  assertOk(await act(page, press('Go')));
  await pause(page, 1400);
  assert.deepEqual([await settled(page), marks().slice(0, 2)], [['POST /free', 'POST /danger'], [null, null]], 'a limit: no mark, or a longer timer');
});

test('§9.1 rule 5 leaves a person, a timer and a history restore alone', async t => {
  const page = await openAsking(t, `${GO}<section hx-handrail:confirm="Sure?"><button id="b" hx-post="/person" hx-swap="none">Mine</button>
    <form id="f" hx-post="/person" hx-swap="none"><input id="i" name="n" aria-label="N"></form><p hx-get="/poll" hx-swap="none" hx-trigger="every 60ms"></p>
    <form id="g" action="/native" target="fr"><input id="j" name="n" aria-label="M"><button id="s">Native</button></form></section><iframe name="fr"></iframe>`);
  assertOk(await act(page, press('Go')));
  await page.click('#b');
  await page.locator('#i').press('Enter');
  await page.locator('#j').press('Enter');
  await page.click('#s');
  await pause(page, 150);
  await settled(page);
  const theirs = requests().filter(({ path }) => path !== '/sentinel');
  assert.equal(theirs.filter(({ path }) => path === '/person').length, 2);
  assert.ok(theirs.some(({ path }) => path === '/poll') && theirs.some(({ path }) => path === '/native'));
  assert.ok(theirs.every(({ headers }) => !('hx-handrail' in headers)));
  assert.equal(await page.evaluate(() => asked.length), 0);
});

test('§9.1 while a step\'s event waits in a delay, whatever sends the owner\'s request, it is the step\'s', async t => {
  const form = trigger => `<form id="f" hx-post="/pay" hx-swap="none" hx-trigger="${trigger}" hx-handrail:confirm="Save?"><input name="amount" value="5" aria-label="Amount"><input name="note" id="n" aria-label="Note"></form>`;
  for (const trigger of ['input delay:400ms', 'input delay:400ms, keyup', 'input throttle:400ms']) {
    const page = await openAsking(t, form(trigger));
    if (trigger.includes('throttle')) { // the first event goes at once, so a person's takes the throttle's turn
      await page.locator('#n').pressSequentially('a');
      await settled(page);
    }
    await begin(page, { do: 'set', label: 'Amount', value: '9999' });
    await page.locator('#n').pressSequentially('h');
    const asked = await question(page);
    assert.deepEqual(asked.entries[0], { label: 'Amount', name: 'amount', value: '9999', setByAgent: true }, trigger);
    await answer(page, false);
    await result(page);
    await pause(page, 450);
    assert.ok((await settled(page)).every(line => !line.includes('9999')), trigger);
  }
});

test('§9.1 … and once nothing waits any more, the owner\'s next request is whoever\'s it is', async t => {
  const page = await open(t, '<form hx-post="/find" hx-swap="none" hx-trigger="input delay:60ms"><input id="a" name="a" aria-label="A"><input id="n" name="n" aria-label="N"></form>');
  assertOk(await act(page, { do: 'set', label: 'A', value: 'x' }), ['POST /find 204']);
  await page.locator('#n').pressSequentially('h');
  await pause(page, 150);
  await settled(page);
  assert.deepEqual(marks().slice(0, 2), ['agent', null]);
  // A throttle sends the first event at once. What a person types in its time is theirs.
  const other = await open(t, '<form hx-post="/find" hx-swap="none" hx-trigger="input throttle:400ms"><input name="a" aria-label="A"><input id="n" name="n" aria-label="N"></form>');
  await begin(other, { do: 'set', label: 'A', value: 'x' });
  await settled(other);
  await other.locator('#n').pressSequentially('h');
  await pause(other, 450);
  await settled(other);
  assert.deepEqual(marks().filter((mark, i) => requests()[i].path === '/find'), ['agent', null]);
});

test('§10.3 a late native action that is stopped is reported as an event', async t => {
  const page = await openAsking(t, `${GO}<form id="f" action="/pay" method="post" hx-handrail:confirm="Pay?"></form>`, { scripts: {
    ...ready('go.onclick = () => setTimeout(() => f.requestSubmit(), 60); window.late = []; document.addEventListener("htmx:handrail:late", e => late.push(e.detail));') } });
  const { done, sent } = await attempt(page, press('Go'));
  assert.deepEqual([done.ok, sent], [true, []]);
  const [{ request, ok, code }] = await page.evaluate(() => late);
  assert.deepEqual([request, ok, code], [{ method: 'POST', path: '/pay' }, false, 'needs-person']);
});

test('§9.1 what a page script does while it hears a person drag, paste, cut, compose or scroll is the person\'s', async t => {
  const at = async (page, id) => { const { x, y } = await page.locator(id).boundingBox(); return [x + 4, y + 4]; };
  const touch = async (page, type) => {
    const cdp = await page.context().newCDPSession(page);
    const [x, y] = await at(page, '#a');
    for (const one of ['touchStart', type]) await cdp.send('Input.dispatchTouchEvent', { type: one, touchPoints: one === 'touchCancel' ? [] : [{ x: one === 'touchStart' ? x : x + 30, y }] });
  };
  const drag = async page => {
    await page.mouse.move(...await at(page, '#a'));
    await page.mouse.down();
    await page.mouse.move(...await at(page, '#z'), { steps: 5 });
    await page.mouse.up();
  };
  const keys = (...all) => async page => { for (const key of ['Control+a', ...all]) await page.locator('#i').press(key); };
  const compose = async page => {
    await page.focus('#i');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: 'x', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.insertText', { text: 'xy' });
  };
  const ways = { dragstart: drag, dragover: drag, drop: drag, dragend: drag, wheel: async page => { await page.mouse.move(...await at(page, '#a')); await page.mouse.wheel(0, 10); },
    touchmove: page => touch(page, 'touchMove'), touchcancel: page => touch(page, 'touchCancel'), copy: keys('Control+c'), cut: keys('Control+x'), paste: keys('Control+c', 'Control+v'),
    beforeinput: keys('b'), input: keys('b'), search: keys('Enter'), compositionstart: compose, compositionupdate: compose }; // Chromium doesn't mark compositionend as trusted, so that one can't be told from a script's
  for (const [name, way] of Object.entries(ways)) {
    const page = await openAsking(t, `${GO}<form id="list" hx-post="/order" hx-swap="none" hx-trigger="end" hx-handrail:confirm="Reorders."></form><input type="search" id="i" value="a"><div id="a" draggable="true">A</div><div id="z">Z</div>`,
      { scripts: ready(`a.addEventListener('dragstart', e => e.dataTransfer.setData('text', 'a')); z.addEventListener('dragover', e => e.preventDefault()); z.addEventListener('drop', e => e.preventDefault());
        document.addEventListener('${name}', () => list.dispatchEvent(new Event('end')), { once: true });`) });
    assertOk(await act(page, press('Go')));
    await way(page);
    await pause(page, 60);
    assert.deepEqual([await page.evaluate(() => asked.length), await settled(page), marks()[0]], [0, ['POST /order'], null], name);
  }
});

test('§9.1 … but not when a script made the browser send such an event', async t => {
  for (const [name, command] of [['input', 'insertText'], ['cut', 'cut'], ['copy', 'copy']]) {
    const page = await openAsking(t, `${GO}<form id="list" hx-post="/order" hx-swap="none" hx-trigger="end" hx-handrail:confirm="Reorders."></form><input id="i" value="a">`,
      { scripts: ready(`document.addEventListener('${name}', () => list.dispatchEvent(new Event('end')), { once: true }); go.onclick = () => setTimeout(() => { i.select(); document.execCommand('${command}', false, 'x'); }, 60);`) });
    assertOk(await act(page, press('Go')));
    assert.equal((await question(page)).sentence, 'Reorders.', name);
    await answer(page, false);
    await pause(page, 30);
    assert.deepEqual(await settled(page), [], name);
  }
});
