// Where a mark stands, crossed with how the agent acts, what comes of it and whether a rule permits it (§10.3 "What has a
// confirm"). The server's log is the judge: nothing that is covered reaches it before a yes, or at all after a no.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { controls, open, sent, snapshot } from './helpers.mjs';
import { act, answer, begin, codeOf, openAsking, pause, press, question, ready, result, settled } from './acting.mjs';

const MARKS = ['control', 'submitter', 'form', 'box around control', 'box around form', 'hx-confirm', 'hx-confirm inherited'];
const VERBS = ['press', 'submit form', 'submit button', 'follow', 'set', 'open', 'close'];
/** Who makes the request: the control, its form, another element with `from:`, the browser, hx-boost, js: code, or htmx.ajax() in a page script. */
const WAYS = ['own', 'form', 'other', 'native form', 'native link', 'boost', 'js', 'ajax'];
/** A link that only opens a page. */
const opens = way => way === 'native link' || way === 'boost';

const isSubmit = verb => verb.startsWith('submit');
const isQuiet = verb => verb === 'open' || verb === 'close';
const isHx = mark => mark.startsWith('hx-confirm');

function isPossible(verb, way, mark) {
  if (opens(way)) return verb === 'follow' && mark !== 'submitter';
  if (way === 'native form' && verb !== 'press' && !isSubmit(verb)) return false;
  if (way === 'ajax' && isHx(mark)) return false; // no element owns that request
  return isSubmit(verb) ? way !== 'own' && mark !== 'control' : mark !== 'submitter'; // the control is the form
}

/** What §10.3 says. Where it doesn't, the stricter reading. */
function isCovered(verb, way, mark) {
  if (isHx(mark)) return !way.startsWith('native'); // htmx's own question, which counts for js: code as well
  if (mark === 'control' || mark === 'submitter') return true;
  if (mark === 'form' && opens(way)) return false; // "Cancel" in a form that asks
  if (verb === 'set') { // only what is owned inside the mark, and a form's doesn't reach its fields
    if (mark === 'form') return way === 'form';
    return way === 'own' || way === 'js' || (way === 'form' && mark === 'box around form');
  }
  return true;
}

/** Nothing in the markup shows that a page script will call htmx.ajax(), where the action itself asks nothing. */
const isForeseen = (verb, way, mark) => way !== 'ajax' || !((isQuiet(verb) && mark !== 'control') || (['press', 'follow'].includes(verb) && mark === 'form'));

function markup({ id, verb, way, mark }) {
  const event = isSubmit(verb) ? 'submit' : { press: 'click', follow: 'click', set: 'change', open: 'toggle', close: 'close' }[verb];
  const attributes = { control: [], submitter: [], form: [], other: [] };
  const url = `/r/${id}`;
  const owner = way === 'other' ? 'other' : isSubmit(verb) || way.includes('form') ? 'form' : 'control';
  if (way === 'js') attributes[owner].push(`hx-post="js:hit(${id})"`);
  else if (way === 'native form') attributes.form.push(`action="${url}" method="post"`);
  else if (way === 'ajax') attributes[owner].push(`data-ajax="${event} ${url}"`);
  else if (way === 'boost') attributes.control.push('hx-boost="true" hx-swap="none"');
  else if (way !== 'native link') attributes[owner].push(`hx-post="${url}" hx-swap="none"`);
  if (way === 'other') attributes.other.push(`hx-trigger="${event} from:#${isSubmit(verb) ? 'f' : 'c'}${id}"`);
  else if (way === 'form' && verb !== 'press' && !isSubmit(verb)) attributes.form.push(`hx-trigger="${event} from:#c${id}"`);
  else if (owner === 'control' && (isQuiet(verb) || verb === 'set')) attributes.control.push(`hx-trigger="${event}"`);
  if (way === 'other' && isSubmit(verb)) attributes.form.push('data-stop');
  const MARK = 'hx-handrail:confirm="Sure?"';
  if (mark === 'hx-confirm') attributes[way === 'native form' ? 'form' : owner].push('hx-confirm="Sure?"');
  else if (attributes[mark]) attributes[mark].push(MARK);
  const box = (at, html) => {
    if (mark === `box around ${at}`) return `<section ${MARK}>${html}</section>`;
    return mark === 'hx-confirm inherited' && owner === at ? `<div hx-confirm:inherited="Sure?">${html}</div>` : html;
  };
  const its = `id="c${id}" ${attributes[isSubmit(verb) ? 'submitter' : 'control'].join(' ')}`;
  const isPlain = verb === 'press' && !way.includes('form');
  const href = opens(way) ? url : '#x';
  const control = { press: `<button ${isPlain ? 'type="button"' : ''} ${its}>Go ${id}</button>`, follow: `<a href="${href}" ${its}>Go ${id}</a>`,
    set: `<input name="n" aria-label="Go ${id}" ${its}>`, open: `<details ${its}><summary>Go ${id}</summary>x</details>`,
    close: `<dialog open aria-label="Go ${id}" ${its}>x</dialog>` }[verb] ?? `<button ${its}>Go ${id}</button>`;
  return `${box('form', `<form id="f${id}" aria-label="Form ${id}" ${attributes.form.join(' ')}>${box('control', control)}</form>`)}
    ${way === 'other' ? box('other', `<p ${attributes.other.join(' ')}></p>`) : ''}`;
}

const CASES = VERBS.flatMap(verb => WAYS.flatMap(way => MARKS.filter(mark => isPossible(verb, way, mark)).map(mark => ({ verb, way, mark }))))
  .map((one, id) => ({ ...one, id }));

/** Answers the questions of each step in turn from \`says\`, and notes each question in the server's log. */
const PAGE = says => ready(`const later = setTimeout;
  window.setTimeout = (run, ms, ...more) => later(run, ms === 500 ? 0 : ms, ...more); // the pause between questions has its own test
  for (const el of document.querySelectorAll('[data-ajax]')) {
    const [name, url] = el.dataset.ajax.split(' ');
    el.addEventListener(name, event => { if (name === 'submit') event.preventDefault(); htmx.ajax('POST', url, { target: '#out', swap: 'none' }); });
  }
  for (const el of document.querySelectorAll('[data-stop]')) el.addEventListener('submit', event => event.preventDefault());
  let count = 0;
  let now = null;
  window.run = async (id, step) => {
    count = 0;
    now = id;
    const { ok, error } = await htmx.handrail.act({ steps: [{ ...step, label: step.label + ' ' + id }] });
    if (!ok) await new Promise(done => later(done, 20));
    for (let i = 0; ok && i < 400; i++) { // the browser sends a native one later, and the next would cancel it
      if (await (await fetch('/arrived?' + id)).text() === 'yes') break;
      await new Promise(done => later(done, 5));
    }
    await fetch('/end/' + id + '?' + (error?.code ?? 'ok'));
  };
  htmx.handrail.use({ confirm: async () => { await fetch('/asked/' + now); return ${JSON.stringify(says)}[count++] ?? false; } });`);

/** Runs js: attributes, which a page under script-src 'self' needs an extension for. */
const RUN = `htmx.registerExtension('run', { init: api => api.initSecurity(null, null, function (...parts) {
  return () => fetch('/r/' + /hit\\((\\d+)/.exec(parts.at(-1))[1], { method: 'POST' }); }) });`;

/** Runs every case, and gives for each what the server saw of it: 'asked', 'sent', and the step's code. */
async function runAll(t, says, rule, cases) {
  const seen = new Map();
  const described = new Map();
  for (let from = 0; from < cases.length; from += 45) {
    const some = cases.slice(from, from + 45);
    const page = await open(t, `${some.map(markup).join('')}<p id="out"></p><p id="x"></p>`, { config: '{"handrail": {"limit": 1000}}',
      routes: { '/arrived': ({ query }) => sent().some(line => line.split(/[ ?]/)[1] === `/r/${query}`) ? 'yes' : 'no' },
      scripts: { '/run.js': RUN, ...PAGE(says), ...rule && { '/rule.js': 'htmx.handrail.use({ allow: () => true });' } } });
    const labels = new Map((await controls(page)).map(one => [one.label, one.confirm]));
    for (const { id, verb } of some) described.set(id, labels.get(`${isSubmit(verb) ? 'Form' : 'Go'} ${id}`));
    await page.evaluate(async steps => { for (const [id, step] of steps) await run(id, step); }, some.map(({ id, verb }) => [id,
      { do: verb.split(' ')[0], label: verb === 'submit form' ? 'Form' : 'Go', ...verb === 'set' && { value: 'x' } }]));
    await pause(page, 100);
    for (const line of sent()) {
      const [, what, id, code] = /^\w+ \/(\w+)(?:\/(\d+))?(?:\?([\w-]+))?/.exec(line);
      const word = { r: 'sent', asked: 'asked', end: code }[what];
      if (word) seen.set(Number(id), [seen.get(Number(id)), word].filter(Boolean).join(' '));
    }
  }
  return { seen, described };
}

for (const rule of [false, true]) {
  test(`§10.3 every mark, verb and outcome, ${rule ? 'with a rule that permits it' : 'without a rule'}: what is covered waits for a yes, and is described so`, async t => {
    const wrong = [];
    const check = (one, what, isRight) => { if (!isRight) wrong.push(`${one.mark} | ${one.verb} | ${one.way}: ${what}`); };
    const all = ['yes', 'yes', 'yes'].map(() => true);
    const { seen, described } = await runAll(t, all, rule, CASES);
    for (const one of CASES) {
      const covered = isCovered(one.verb, one.way, one.mark);
      const line = seen.get(one.id);
      check(one, `${covered ? 'covered' : 'not covered'}, all yes: ${line}`, (covered ? /^(asked )+sent ok$/ : /^sent ok$/).test(line));
      const says = covered && isForeseen(one.verb, one.way, one.mark) ? 'Sure?' : undefined;
      check(one, `described with ${described.get(one.id)}`, described.get(one.id)?.replace(' This runs code on the page.', '') === says);
    }
    // No to the first question, and for those with two, no to the second.
    for (const count of [1, 2]) {
      const cases = CASES.filter(({ id }) => (seen.get(id).match(/asked/g) ?? []).length >= count);
      const { seen: after } = await runAll(t, all.slice(0, count - 1), rule, cases);
      for (const one of cases) check(one, `no to question ${count}: ${after.get(one.id)}`, after.get(one.id) === `${'asked '.repeat(count)}declined`);
    }
    assert.deepEqual(wrong, []);
    assert.ok(CASES.length > 180 && VERBS.every(verb => WAYS.every(way => CASES.some(one => one.verb === verb && one.way === way) || !isPossible(verb, way, 'form'))));
  });
}

test('§10.3 and where the table doesn\'t reach: a mark that appears late, another button, two marks, and the browser as well as htmx', async t => {
  const BOX = 'hx-handrail:confirm="Box."';
  const form = (attributes, button) => `<form id="f" ${attributes}>${button}</form>`;
  const submits = 'go.onclick = () => f.requestSubmit(b);';
  const GO_TOO = '<button type="button" id="go">Go</button>';
  const other = `<section ${BOX}><button id="b">Save</button></section>`;
  const cases = [
    // A rule's permission was for a form that nothing covered.
    ['a listener adds the mark', form('action="/x" method="post"', '<button id="go">Go</button>'), 'go.onclick = () => f.setAttribute("hx-handrail:confirm", "");', 'needs-person/not-done', []],
    ['a native submit by a button in a marked box', GO_TOO + form('action="/x" method="post"', other), submits, 'needs-person/not-done', []],
    ['an htmx submit by a button in a marked box', GO_TOO + form('hx-post="/x" hx-swap="none"', other), submits, 'declined/not-done', ['Box.']],
    ['the control\'s own words come first', '<button id="go" hx-post="/y" hx-swap="none" hx-handrail:confirm="Own.">Go</button><p hx-post="/x" hx-swap="none" hx-trigger="click from:#go" hx-handrail:confirm="Other."></p>', '', 'declined/not-done', ['Own.']],
    ['the browser acts as well as htmx', form('action="/x" method="post" hx-post="/y" hx-swap="none" hx-trigger="submit passive" hx-confirm="Sure?"', '<button id="go">Go</button>'), '', 'declined/not-done', ['Sure?']]
  ];
  for (const [name, html, script, code, sentences] of cases) {
    const page = await openAsking(t, html, { scripts: { ...ready(script), '/rule.js': 'htmx.handrail.use({ allow: () => true });' } });
    await begin(page, press('Go'));
    for (const i of sentences.keys()) {
      await question(page, i + 1);
      await answer(page, false);
    }
    assert.equal(codeOf(await result(page)), code, name);
    assert.deepEqual([await page.evaluate(() => asked.map(one => one.sentence)), await settled(page)], [sentences, []], name);
  }
});

/** Follows or presses "Go", says no to every question, and gives [described confirm, code, questions, what was sent]. */
async function refuseAll(t, html, script = '', step = { do: 'follow', label: 'Go' }) {
  const page = await open(t, html, { scripts: ready(`window.asked = [];
    htmx.handrail.use({ confirm: async ({ sentence }) => { asked.push(sentence); return false; } }); ${script}`) });
  const described = (await snapshot(page)).controls.find(one => one.label === 'Go' && one.do.includes(step.do));
  const code = codeOf(await act(page, step));
  await pause(page, 60); // the browser sends a native one later
  return [described.confirm, code, await page.evaluate(() => asked), await settled(page)];
}

const inForm = (inner, more = '') => `<form id="f" hx-handrail:confirm="Form."><input name="n" value="1" aria-label="N">${inner}</form>${more}<p id="x">x</p>`;
const POST_OTHER = 'a.addEventListener("click", () => { htmx.ajax("POST", "/other", { swap: "none" }); });';
const OTHER = '<p hx-post="/other" hx-swap="none" hx-trigger="click from:#a"></p>';
const PRESS = press('Go');

test('§10.3 a form\'s mark leaves alone a link in it that only opens a page or fragment', async t => {
  const boosted = '<a id="a" href="/next?a=1#x" hx-boost="true" hx-swap="none">Go</a>';
  const cases = [
    ['a page', '<a href="/next">Go</a>', ['GET /next']],
    ['a fragment', '<a href="#x">Go</a>', []],
    ['a link that says so, with an icon', '<a href="/next" role="link"><svg role="img"></svg>Go</a>', ['GET /next']],
    ['boosted', boosted, ['GET /next?a=1']]
  ];
  for (const [name, inner, lines] of cases) assert.deepEqual(await refuseAll(t, inForm(inner)), [undefined, 'ok', [], lines], name);
  // Headers from around it, such as a token, are what every request sends.
  const token = `<div hx-headers:inherited='{"X-Token": "t"}'>${inForm(boosted)}</div>`;
  assert.deepEqual(await refuseAll(t, token), [undefined, 'ok', [], ['GET /next?a=1']], 'a token from around the form');
  // A mark on the link, or on a container that isn't a form, counts as before.
  for (const link of ['<a href="/next" MARK>Go</a>', boosted.replace('<a', '<a MARK')]) {
    const [plain, marked] = ['', 'hx-handrail:confirm="Own."'].map(mark => link.replace('MARK', mark));
    const box = html => `<section hx-handrail:confirm="Box.">${html}</section>`;
    assert.deepEqual(await refuseAll(t, inForm(marked)), ['Own.', 'declined/not-done', ['Own.'], []], link);
    assert.deepEqual(await refuseAll(t, inForm(box(plain))), ['Box.', 'declined/not-done', ['Box.'], []], link);
    assert.deepEqual(await refuseAll(t, box(inForm(plain))), ['Box.', 'declined/not-done', ['Box.'], []], link);
  }
});

test('§10.3 … but covers one that acts as a button, sends something or can run code', async t => {
  const boosted = more => `<a id="a" href="/next" hx-boost="true" hx-swap="none" ${more}>Go</a>`;
  const cases = [
    ['its own request', '<a href="/next" hx-get="/own" hx-swap="none">Go</a>'],
    ['its own request, on another event', '<a href="/next" hx-get="/own" hx-trigger="mouseenter">Go</a>'],
    ['its own request, once', '<a href="/next" hx-get="/own" hx-swap="none" hx-trigger="click once">Go</a>'],
    ['js: code', '<a href="/next" hx-get="js:pay()">Go</a>'],
    ['role="button"', '<a href="/next" role="button">Go</a>'],
    ['role="menuitem"', '<a href="/next" role="menuitem">Go</a>'],
    ['a button in it, pressed', '<a href="/next"><button type="button">Go</button></a>', '', PRESS],
    ['a button in it, and the link followed', '<a href="/next"><button type="button">Go</button></a>'],
    ['another owner hears it', '<a id="a" href="/next">Go</a>', '', undefined, OTHER],
    ['another owner hears a boosted one', boosted(''), '', undefined, OTHER],
    ['a WebSocket sender hears it', '<a id="a" href="/next">Go</a>', 's._htmx.ws = { sendInitialized: true };', undefined, '<p id="s" hx-on="click from:#a -> window.ran = 1"></p>'],
    ['the form\'s own request hears it', '<a href="/next">Go</a>', 'f.setAttribute("hx-post", "/other"); f.setAttribute("hx-trigger", "click"); htmx.process(f);'],
    ['onclick', '<a id="a" href="/next">Go</a>', 'a.onclick = () => {};'],
    ['hx-on', '<a href="/next" hx-on:click="window.ran = 1">Go</a>'],
    ['hx-on on a boosted one', boosted('hx-on:click="window.ran = 1"')],
    ['hx-on around it', '<div hx-on:click="window.ran = 1"><a href="/next">Go</a></div>'],
    ['hx-on on one boosted on another event', boosted('hx-trigger="mouseenter" hx-on:click="window.ran = 1"')],
    ['role="button" without a page', '<a href="#" role="button">Go</a>'],
    ['onclick without a page', '<a id="a" href="#">Go</a>', 'a.onclick = () => {};'],
    ['ping', '<a href="/next" ping="/other">Go</a>'],
    ['boosted, with POST', boosted('hx-method="post"')],
    ['boosted, with POST in its config', boosted('hx-config="method:POST"')],
    ['boosted, with values', boosted('hx-vals=\'{"pay": 1}\'')],
    ['boosted, with the form\'s fields', boosted('hx-include="closest form"')],
    ['boosted, with headers of its own', boosted('hx-headers=\'{"X-Delete": "1"}\'')],
    ['boosted, with headers of its own in another spelling', boosted('hx-headers:append=\'{"X-Delete": "1"}\'')],
    ['boosted, with headers in its config', boosted('hx-config=\'{"headers": {"X-Delete": "1"}}\'')],
    ['boosted, with an escaped key in its config', boosted('hx-config=\'{"\\u006dethod": "POST"}\'')],
    ['boosted, with an escaped key in its boost', '<a href="/next" hx-boost=\'{"\\u0072equest": {"headers": {"X-Delete": "1"}}}\' hx-swap="none">Go</a>'],
    // Where the answer goes, and how, is part of what it does: a delete swap removes what it targets.
    ['boosted, with a delete swap and a target', '<a href="/next" hx-boost="true" hx-swap="delete" hx-target="#x">Go</a>'],
    ['boosted, with a target', boosted('hx-target="#x"').replace(' hx-swap="none"', '')],
    ['boosted, with a swap from around it', `<div hx-swap:inherited="delete">${boosted('').replace(' hx-swap="none"', '')}</div>`],
    ['boosted, with a target in its swap', boosted('').replace('"none"', '"innerHTML target:#x"')],
    ['boosted, with a target in its swap as JSON', boosted('').replace('hx-swap="none"', 'hx-swap=\'innerHTML {"target": "#x"}\'')],
    ['boosted, with a swap in its boost', '<a href="/next" hx-boost="swap:delete target:#x">Go</a>']
  ];
  for (const [name, inner, script, step, more] of cases) {
    const [described, code, asked, lines] = await refuseAll(t, inForm(inner, more), script, step);
    assert.deepEqual([described?.slice(0, 5), code, asked[0]?.slice(0, 5), lines], ['Form.', 'declined/not-done', 'Form.', []], name);
  }
  // A config that can't be read counts as doing more. htmx then fails on it and sends nothing.
  const unread = await open(t, inForm(boosted('hx-config=\'{"timeout": \'')), { allow: /JSON/ });
  assert.equal((await snapshot(unread)).controls.find(one => one.label === 'Go').confirm, 'Form.', 'a config that can\'t be read');
  assert.deepEqual(await refuseAll(t, '<form action="/next" hx-boost="true" hx-handrail:confirm="Form."><button>Go</button></form>', '', PRESS),
    ['Form.', 'declined/not-done', ['Form.'], []], 'a boosted form');
});

test('§10.3 … and what nothing in the markup shows is still held or stopped', async t => {
  const boosted = '<a id="a" href="/next" hx-boost="true" hx-swap="none">Go</a>';
  const go = link => `<button type="button" id="go">Go</button>${inForm(link)}`;
  const cases = [
    ['htmx.ajax() in its listener', inForm('<a id="a" href="#x">Go</a>'), POST_OTHER, undefined, 'declined/not-done', ['Form.']],
    // The page can't be left while a request of the same step is held.
    ['the same, and the browser would leave', inForm('<a id="a" href="/next">Go</a>'), POST_OTHER, undefined, 'needs-person/not-done', []],
    ['htmx.ajax() with the link as its source', inForm('<a id="a" href="#x">Go</a>'), 'a.addEventListener("click", () => { htmx.ajax("POST", "/other", { source: a, swap: "none" }); });', undefined, 'declined/not-done', ['Form.']],
    ['a listener makes the boosted request another one', inForm(boosted), 'document.addEventListener("htmx:config:request", ({ detail }) => { detail.ctx.request.method = "POST"; });', undefined, 'declined/not-done', ['Form.']],
    ['a listener gives the boosted request another address', inForm(boosted), 'document.addEventListener("htmx:config:request", ({ detail }) => { detail.ctx.request.action = "/pay"; });', undefined, 'declined/not-done', ['Form.']],
    ['a listener changes the boosted request at the end', inForm(boosted), 'document.addEventListener("htmx:before:request", ({ detail }) => { detail.ctx.request.action = "/pay"; });', undefined, 'changed/not-done', []],
    ['code in place of the boosted request', inForm(boosted), 'document.addEventListener("click", event => { event.stopPropagation(); event.preventDefault(); htmx.ajax("GET", "js:window.ran = 1", { source: a }); }, true);', undefined, 'needs-person/not-done', []],
    ['a listener changes the address', inForm('<a id="a" href="/next">Go</a>'), 'a.addEventListener("click", () => { a.href = "/pay"; });', undefined, 'changed/not-done', []],
    ['a listener marks the link', inForm('<a id="a" href="/next">Go</a>'), 'a.addEventListener("click", () => { a.setAttribute("hx-handrail:confirm", "Own."); });', undefined, 'needs-person/not-done', []],
    // Nobody named the link, and a listener of its own could send something.
    ['another control\'s script clicks it', go('<a id="a" href="/next">X</a>'), 'go.onclick = () => a.click();', PRESS, 'needs-person/not-done', []],
    ['another control\'s script clicks one that acts as a button', go('<a id="a" href="#" role="button">X</a>'), 'go.onclick = () => a.click();', PRESS, 'needs-person/not-done', []],
    ['another control\'s script clicks a boosted one', go(boosted.replace('>Go', '>X')), 'go.onclick = () => a.click();', PRESS, 'declined/not-done', ['Form.']]
  ];
  for (const [name, html, script, step, code, asked] of cases) assert.deepEqual(await refuseAll(t, html, script, step), [undefined, code, asked, []], name);
});
