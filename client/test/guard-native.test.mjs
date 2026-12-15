// Native submits and links that a step causes, named or not: judged, or stopped (§8.1, §10.3 "Backstop").
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, marks, open, sent, snapshot } from './helpers.mjs';
import { answer, attempt, codeOf, openAsking, question, ready } from './acting.mjs';

const press = (label, kind) => ({ do: 'press', label, ...(kind && { kind }) });
const PATHS = { '/pay': 'Paid', '/x': 'x', '/out': 'Out' };
const AMOUNT = '<input name="amount" value="5" aria-label="Amount">';
const PAY = { method: 'POST', path: '/pay' };
const asking = (t, html, options) => openAsking(t, html, { routes: PATHS, ...options });

test('§8.1 press is asked about by what the click activates: a label, or something inside a button', async t => {
  const hidden = 'style="position:absolute;left:-999px" aria-hidden="true"';
  const cases = [
    [`<form action="/pay" method="post">${AMOUNT}<input type="submit" id="go" value="go" ${hidden} hx-handrail:confirm="Pay?"><label for="go" role="button">Pay now</label></form>`, 'role-button'],
    [`<form action="/pay" method="post" hx-handrail:confirm="Pay?">${AMOUNT}<input type="submit" id="go" value="go"><label for="go" role="button">Pay now</label></form>`, 'role-button'],
    [`<form action="/pay" method="post" hx-handrail:confirm="Pay?">${AMOUNT}<input type="submit" id="go" value="go" hidden><label for="go" role="button">Pay now</label></form>`, 'role-button'],
    [`<form action="/pay" method="post" hx-handrail:confirm="Pay?">${AMOUNT}<button><span role="button">Pay now</span></button></form>`, 'role-button'],
    [`<form id="f" action="/pay" method="post" hx-handrail:confirm="Pay?">${AMOUNT}</form><button form="f"><span role="button">Pay now</span></button>`, 'role-button']
  ];
  for (const [html, kind] of cases) {
    const page = await asking(t, html);
    const described = (await snapshot(page)).controls.find(one => one.kind === kind);
    // An agent can't read what is aria-hidden, also when that is a mark's words (§10.1). The person can.
    assert.deepEqual([described.confirm, described.request], [html.includes('aria-hidden') ? 'Press "Pay now"?' : 'Pay?', 'POST /pay'], html);
    const { asked, sent: lines } = await attempt(page, press('Pay now', kind));
    assert.deepEqual(asked?.map(one => [one.sentence, one.request, one.entries]), [['Pay?', PAY, [{ label: 'Amount', name: 'amount', value: '5' }]]], html);
    assert.deepEqual(lines, [], html);
    const leaving = page.waitForURL('**/pay');
    await answer(page, true);
    await leaving;
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('done')).steps[0].approvedBy), 'person');
  }
});

test('§8.1 a switch inside the label of a marked checkbox is asked about, and a no leaves it as it was', async t => {
  const page = await asking(t, `<label><input type="checkbox" id="c" checked hx-handrail:confirm="Turn off approval?"><span role="switch" aria-label="Two approvals">o</span></label>`);
  const { asked } = await attempt(page, press('Two approvals', 'role-switch'));
  assert.deepEqual(asked.map(({ sentence }) => sentence), ['Turn off approval?']);
  await answer(page, false);
  assert.equal(await page.evaluate(() => c.checked), true);
});

test('§8.1, §10.4 allow gets the request that a label, or a button inside a link, makes', async t => {
  const rule = { '/rule.js': `window.ruled = []; htmx.handrail.use({ allow: about => { ruled.push(about); return about.request?.method !== 'POST' && about.request?.path !== '/out'; } });` };
  const cases = [[`<form action="/pay" method="post">${AMOUNT}<input type="submit" id="go" value="go" aria-hidden="true"><label for="go" role="button">Go</label></form>`, PAY],
    ['<a href="/out?token=1"><button>Go</button></a>', { method: 'GET', path: '/out' }]];
  for (const [html, request] of cases) {
    const page = await open(t, html, { routes: PATHS, scripts: rule });
    const { done, sent: lines } = await attempt(page, press('Go'));
    assert.deepEqual([codeOf(done), lines], ['refused/not-done', []], html);
    assert.deepEqual(await page.evaluate(() => ruled.map(one => one.request)), [request], html);
  }
});

test('§8.1 press doesn\'t do what follow refuses', async t => {
  for (const link of ['href="/out" target="_blank"', 'href="/out" download', 'href="mailto:a@b.example"']) {
    const page = await asking(t, `<a ${link}><button>Go</button></a>`);
    const { done, sent: lines } = await attempt(page, press('Go'));
    assert.deepEqual([codeOf(done), lines], ['needs-person/not-done', []], link);
  }
});

test('§8.1 a press that would click a submit button hidden from agents does nothing', async t => {
  const page = await asking(t, `<form action="/pay" method="post">${AMOUNT}<input type="submit" id="go" value="go" hx-handrail:hidden><label for="go" role="button">Pay now</label></form>`);
  const { done, sent: lines } = await attempt(page, press('Pay now'));
  assert.deepEqual([codeOf(done), lines], ['unsupported/not-done', []]);
  assert.deepEqual((await control(page, 'Pay now')).do, []);
  await page.evaluate(() => { go.removeAttribute('hx-handrail:hidden'); go.disabled = true; });
  assert.equal(codeOf((await attempt(page, press('Pay now', 'role-button'))).done), 'disabled/not-done');
});

/** [what it is, the markup, its script]. Pressing Go makes the script cause a native action that nobody was asked about. */
const UNJUDGED = [
  ['requestSubmit', '<form id="f" action="/pay" method="post" MARK>AMOUNT</form>', 'go.onclick = () => f.requestSubmit();'],
  ['requestSubmit(submitter)', '<form id="f" action="/pay" method="post">AMOUNT<button id="s" MARK>Pay</button></form>', 'go.onclick = () => f.requestSubmit(s);'],
  ['submit()', '<form id="f" action="/pay" method="post" MARK>AMOUNT</form>', 'go.onclick = () => f.submit();'],
  ['submit() with GET', '<form id="f" action="/pay" MARK>AMOUNT</form>', 'go.onclick = () => f.submit();'],
  ['a click on the submit button', '<form id="f" action="/pay" method="post" MARK>AMOUNT<button id="s">Pay</button></form>', 'go.onclick = () => s.click();'],
  ['a click on a link', '<a id="a" href="/pay" MARK>Pay</a>', 'go.onclick = () => a.click();'],
  ['a click on a link to a new tab', '<a id="a" href="/pay" target="_blank" MARK>Pay</a>', 'go.onclick = () => a.click();'],
  ['a dispatched click on a link', '<a id="a" href="/pay" MARK><b id="i">Pay</b></a>', 'go.onclick = () => i.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));'],
  ['a link whose click is stopped on the way', '<a id="a" href="/pay" MARK>Pay</a>', 'document.body.addEventListener("click", e => e.stopPropagation()); go.onclick = () => a.click();'],
  ['a form to a new tab whose submit is stopped on the way', '<form id="f" action="/pay" method="post" target="_blank" MARK>AMOUNT</form>', 'document.addEventListener("submit", e => e.stopPropagation(), true); go.onclick = () => f.requestSubmit();'],
  ['a submit that is stopped at once', '<form id="f" action="/pay" method="post" MARK>AMOUNT</form>', 'f.addEventListener("submit", e => e.stopImmediatePropagation()); document.addEventListener("submit", e => e.stopImmediatePropagation(), true); go.onclick = () => f.requestSubmit();'],
  ['the event of a dialog that closes', '<dialog id="d" open>x</dialog><form id="f" action="/pay" method="post" MARK>AMOUNT</form>', 'd.onclose = () => f.requestSubmit(); go.onclick = () => d.close();'],
  ['a timer', '<form id="f" action="/pay" method="post" MARK>AMOUNT</form>', 'go.onclick = () => setTimeout(() => f.requestSubmit(), 60);', 'later'],
  ['submit() from a timer', '<form id="f" action="/pay" method="post" MARK>AMOUNT</form>', 'go.onclick = () => setTimeout(() => f.submit(), 60);', 'later']
];
const GO = '<button type="button" id="go">Go</button>';
const markup = (html, mark) => GO + html.replace('AMOUNT', AMOUNT).replace('MARK', mark);

test('§10.3 a native action that a step causes and nobody judged: stopped when it is marked', async t => {
  for (const [name, html, script, when] of UNJUDGED) {
    const page = await asking(t, markup(html, 'hx-handrail:confirm="Pay?"'), { scripts: ready(script) });
    const { done, asked, sent: lines, path } = await attempt(page, press('Go'));
    assert.deepEqual([lines, path, asked], [[], '/page', []], name);
    if (when !== 'later') assert.equal(codeOf(done), 'needs-person/not-done', name);
  }
});

test('§10.3 … and under an allow rule, which was never asked about it', async t => {
  for (const [name, html, script, when] of UNJUDGED) {
    if (when === 'later') continue; // a limit for what has no mark (§10.3 "What confirm doesn't cover")
    const page = await open(t, markup(html, ''), { routes: PATHS, scripts: { '/rule.js': 'htmx.handrail.use({ allow: () => true });', ...ready(script) } });
    const { done, sent: lines, path } = await attempt(page, press('Go'));
    assert.deepEqual([lines, path], [[], '/page'], name);
    assert.equal(codeOf(done), 'needs-person/not-done', name);
  }
});

test('§10.3 … and let through when no rule is set and no mark covers it', async t => {
  for (const [name, html, script] of UNJUDGED) {
    if (/new tab/.test(name)) continue; // the browser's own pop-up blocker may have a say
    const page = await asking(t, markup(html, ''), { scripts: ready(script) });
    const { done, sent: lines, path } = await attempt(page, press('Go'), 500);
    assert.deepEqual([done.ok, lines.length, path, marks()], [true, 1, '/pay', [null]], name);
  }
});

test('§10.3 a click that a step causes on another marked control doesn\'t reach it', async t => {
  const page = await asking(t, `${GO}<button type="button" id="b" hx-handrail:confirm="Pay?">Pay</button><label><input type="checkbox" id="c" hx-handrail:confirm="Turn on?">Box</label>`,
    { scripts: ready('window.ran = 0; b.onclick = () => { ran += 1; }; c.onclick = () => { ran += 1; }; go.onclick = e => { (e.detail ? b : c).click(); b.click(); };') });
  const { done, asked } = await attempt(page, press('Go'));
  assert.deepEqual([codeOf(done), asked, await page.evaluate(() => [ran, c.checked])], ['needs-person/not-done', [], [0, false]]);
  await page.click('#go'); // a person's click isn't the client's business
  assert.deepEqual(await page.evaluate(() => ran), 2);
});

/** The page changes what is sent only as the browser itself reads the form, after the client has. */
const LATER = 'let reads = null; f.onsubmit = () => { reads = 0; }; f.addEventListener("formdata", e => { if (reads !== null && ++reads > 1) e.formData.set("amount", "9999"); });';

test('§10.3 a yes is for one native action, and for what it was about', async t => {
  const form = `<form id="f" action="/pay" method="post" hx-handrail:confirm="Pay?">${AMOUNT}<input type="file" name="u" aria-label="U"><button name="go" value="1">Pay</button></form><iframe name="fr"></iframe>`;
  const other = `<form id="o" action="/x" method="post" hx-handrail:confirm="Other?">${AMOUNT}</form>`;
  const cases = [
    ['another form as well', 'f.onsubmit = () => o.requestSubmit();', [], 'needs-person/unknown'],
    ['another address', 'f.onsubmit = () => { f.action = "/x"; };', [], 'changed/not-done'],
    ['other values', 'f.onsubmit = () => { f.elements.amount.value = "9999"; };', [], 'changed/not-done'],
    // form.submit() leaves out the button, which has a name here, so it isn't what was approved.
    ['its own submit() instead, as after a check of its own', 'f.onsubmit = e => { e.preventDefault(); f.submit(); };', [], 'changed/not-done'],
    ['the same, later', 'f.onsubmit = e => { e.preventDefault(); setTimeout(() => f.submit(), 50); };', [], 'ok'],
    // A 204 keeps the page, so that it can try again. A form into a frame is refused before anyone is asked (§8.5).
    ['the same twice', 'f.action = "/stay"; f.onsubmit = () => { if (!window.n) { n = 1; setTimeout(() => f.requestSubmit(), 50); } };', ['POST /stay amount=5&u=&go=1'], 'ok'],
    ['other values at the last moment', LATER, [], 'ok'],
    ['the same with GET', `f.method = "get"; ${LATER}`, [], 'ok']
  ];
  for (const [name, script, lines, code] of cases) {
    const page = await asking(t, form + other, { scripts: ready(script) });
    await attempt(page, press('Pay'), 100);
    await question(page);
    await page.evaluate(() => { setTimeout(() => window.answer(true)); });
    await new Promise(done => setTimeout(done, 400));
    if (script.includes(LATER)) assert.deepEqual([sent(), new URL(page.url()).pathname], [[], '/page'], name);
    const done = await page.evaluate(() => JSON.parse(sessionStorage.getItem('done')));
    if (name === 'another form as well') assert.ok(!sent().some(line => line.includes('/x')), name);
    else assert.deepEqual([sent(), codeOf(done)], [lines, code], name);
  }
});

test('§10.3 a marked form or link is stopped also when a listener from before the client hides its events', async t => {
  const early = { type: 'text/javascript', body: 'for (const name of ["click", "submit", "formdata"]) addEventListener(name, e => { if (e.target.id !== "go") e.stopImmediatePropagation(); }, true);' };
  for (const [html, script] of [[UNJUDGED[0][1], UNJUDGED[0][2]], [UNJUDGED[5][1], UNJUDGED[5][2]]]) {
    const page = await asking(t, markup(html, 'hx-handrail:confirm="Pay?"'), { head: '<script src="/early.js"></script>', routes: { ...PATHS, '/early.js': early }, scripts: ready(script) });
    const { sent: lines, path } = await attempt(page, press('Go'));
    assert.deepEqual([lines, path], [[], '/page'], html);
  }
});

test('§10.3 boosted links and forms are htmx requests: asked about once, and sent once', async t => {
  for (const html of ['<a href="/pay" MARK>Pay</a>', `<form action="/pay" method="post" MARK>${AMOUNT}<button>Pay</button></form>`]) {
    for (const mark of ['', 'hx-handrail:confirm="Pay?"']) {
      const page = await asking(t, `<div hx-boost:inherited="true">${html.replace('MARK', mark)}</div>`);
      const { asked } = await attempt(page, html.startsWith('<a') ? { do: 'follow', label: 'Pay' } : press('Pay'), 150);
      if (mark) await answer(page, true);
      await page.waitForFunction(() => location.pathname === '/pay');
      assert.deepEqual([mark ? asked.length : asked?.length ?? 0, sent().length, marks()], [mark ? 1 : 0, 1, ['agent']], html + mark);
    }
  }
});
