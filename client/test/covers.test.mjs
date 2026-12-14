// Where a mark stands, crossed with how the agent acts, what comes of it and whether a rule permits it (§10.3 "What has a
// confirm"). The server's log is the judge: nothing that is covered reaches it before a yes, or at all after a no.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { controls, open, sent } from './helpers.mjs';
import { answer, begin, codeOf, openAsking, pause, press, question, ready, result, settled } from './acting.mjs';

const MARKS = ['control', 'submitter', 'form', 'box around control', 'box around form', 'hx-confirm', 'hx-confirm inherited'];
const VERBS = ['press', 'submit form', 'submit button', 'follow', 'set', 'open', 'close'];
/** Who makes the request: the control, its form, another element with `from:`, the browser, js: code, or htmx.ajax() in a page script. */
const WAYS = ['own', 'form', 'other', 'native form', 'native link', 'js', 'ajax'];

const isSubmit = verb => verb.startsWith('submit');
const isQuiet = verb => verb === 'open' || verb === 'close';
const isHx = mark => mark.startsWith('hx-confirm');

function isPossible(verb, way, mark) {
  if (way === 'native link') return verb === 'follow' && mark !== 'submitter';
  if (way === 'native form' && verb !== 'press' && !isSubmit(verb)) return false;
  if (way === 'ajax' && isHx(mark)) return false; // no element owns that request
  return isSubmit(verb) ? way !== 'own' && mark !== 'control' : mark !== 'submitter'; // the control is the form
}

/** What §10.3 says. Where it doesn't, the stricter reading. */
function isCovered(verb, way, mark) {
  if (isHx(mark)) return !way.startsWith('native'); // htmx's own question, which counts for js: code as well
  if (mark === 'control' || mark === 'submitter') return true;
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
  const href = way === 'native link' ? url : '#x';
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
    ['the control\'s own words come first', '<button id="go" hx-post="/y" hx-swap="none" hx-handrail:confirm="Own.">Go</button><p hx-post="/x" hx-swap="none" hx-trigger="click from:#go" hx-handrail:confirm="Other."></p>', '', 'declined/not-done', ['Own.', 'Own.']],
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
