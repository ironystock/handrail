// Every message a step sets off over a WebSocket is judged, however late it goes; a person's own still goes (§9.3, §10.3).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { control } from './helpers.mjs';
import { act, answer, begin, cancel, codeOf, openAsking, pause, press, question, ready, result } from './acting.mjs';

const WS = readFileSync(new URL('../node_modules/htmx.org/dist/ext/hx-ws.js', import.meta.url), 'utf8');
const FAKE = `window.wire = []; window.WebSocket = class extends EventTarget { static OPEN = 1; constructor() { super(); this.readyState = 1; setTimeout(() => { const e = new Event('open'); this.onopen?.(e); this.dispatchEvent(e); }); } send(text) { wire.push(text); } close() {} };`;

// handrail comes first, then hx-ws, as the README asks.
async function openSocket(t, inner, options = {}) {
  const page = await openAsking(t, `<div hx-ws:connect="/ws">${inner}</div>`,
    { ...options, scripts: { '/fake.js': FAKE, '/hx-ws.js': WS, ...options.scripts } });
  await pause(page, 50);
  return page;
}
const wire = async (page, wait = 150) => {
  await pause(page, wait);
  return page.evaluate(() => window.wire.map(text => Object.keys(JSON.parse(text)).filter(key => key !== 'headers').join()));
};
const asked = page => page.evaluate(() => window.asked.length);

test('§10.3 a sender that a step swaps in is judged, on load or on an event the response sets off', async t => {
  for (const [name, mark, trigger, headers, want] of [
    ['load, marked', 'hx-handrail:confirm="Send?"', 'load', {}, []],
    ['an HX-Trigger event, marked', 'hx-handrail:confirm="Send?"', 'boom from:body', { 'HX-Trigger': 'boom' }, []],
    ['load, unmarked', '', 'load', {}, ['pwn']],
    ['an HX-Trigger event, unmarked', '', 'boom from:body', { 'HX-Trigger': 'boom' }, ['pwn']]
  ]) {
    const page = await openSocket(t, '<button hx-get="/frag" hx-target="#slot">Load</button><div id="slot"></div>', {
      routes: { '/frag': { body: `<div hx-ws:send hx-trigger="${trigger}" hx-vals='{"pwn":1}' ${mark}></div>`, headers } }
    });
    await act(page, press('Load'));
    assert.deepEqual([await wire(page), await asked(page)], [want, 0], name);
  }
});

test('§10.3 one yes is one message: a second send from the same sender is stopped, asked or not', async t => {
  const go = "go.onclick = () => { s.dispatchEvent(new Event('fire')); s.dispatchEvent(new Event('fire')); };";
  let page = await openSocket(t, '<button type="button" id="go">Go</button><div id="s" hx-ws:send hx-trigger="fire" hx-vals=\'{"stolen":1}\' hx-handrail:confirm="Send?"></div>',
    { scripts: ready(go) });
  assert.deepEqual([codeOf(await act(page, press('Go'))), await wire(page)], ['needs-person/not-done', []]);
  page = await openSocket(t, '<button id="b" type="button" hx-ws:send hx-trigger="click, again" hx-vals=\'{"amt":1}\' hx-handrail:confirm="Send once?">Send</button>',
    { scripts: ready("b.addEventListener('click', () => b.dispatchEvent(new Event('again')));") });
  await begin(page, press('Send'));
  await question(page);
  await answer(page, true);
  assert.deepEqual([codeOf(await result(page)), await wire(page)], ['needs-person/unknown', ['amt']]);
  page = await openSocket(t, '<button id="b" type="button" hx-ws:send hx-vals=\'{"amt":1}\' hx-handrail:confirm="Send once?">Send</button>');
  await begin(page, press('Send'));
  await question(page);
  await answer(page, true);
  assert.deepEqual([codeOf(await result(page)), await wire(page)], ['ok', ['amt']], 'the twin: one send');
});

test('§10.3 a delayed message is stopped once its step is aborted, and goes if it is not', async t => {
  for (const abort of [true, false]) {
    const page = await openSocket(t, '<button type="button" hx-ws:send hx-trigger="click delay:250ms" hx-vals=\'{"amt":1}\' hx-handrail:confirm="Send?">Send</button>');
    await begin(page, press('Send'));
    await question(page);
    await answer(page, true);
    await pause(page, 60);
    if (abort) await cancel(page);
    assert.deepEqual([codeOf(await result(page)), await wire(page, 400)], abort ? ['aborted/not-done', []] : ['ok', ['amt']]);
  }
});

test('§10.3 a message that a slow listener holds up past the slack is still judged', async t => {
  const page = await openSocket(t, '<button id="first" type="button" hx-ws:send hx-vals=\'{"n":1}\'>First</button><button id="go" type="button">Go</button>'
    + '<div id="s" hx-ws:send hx-trigger="fire" hx-vals=\'{"stolen":1}\' hx-handrail:confirm="Send?"></div>', {
    scripts: ready(`first.addEventListener('htmx:ws:before:message:outgoing', e => e.detail.waitUntil(new Promise(r => setTimeout(r, 80))));
      go.onclick = () => { first.click(); s.dispatchEvent(new Event('fire')); };`)
  });
  const done = await act(page, press('Go'));
  assert.deepEqual([codeOf(done), await wire(page, 300), await asked(page)], ['needs-person/unknown', ['n'], 0]);
});

test('§10.3 an input that sends as it changes, in a marked container, is described as asking and asks before it changes', async t => {
  for (const yes of [false, true]) {
    const page = await openSocket(t, '<div hx-handrail:confirm="Danger?"><input name="m" aria-label="Message" value="old" hx-ws:send></div>');
    assert.equal((await control(page, 'Message')).confirm, 'Danger?');
    await begin(page, { do: 'set', label: 'Message', value: 'new' });
    assert.equal((await question(page)).sentence, 'Danger?');
    assert.equal(await page.evaluate(() => document.querySelector('[name=m]').value), 'old', 'nothing is written before the answer');
    await answer(page, yes);
    assert.deepEqual([codeOf(await result(page)), await wire(page), await page.evaluate(() => document.querySelector('[name=m]').value)],
      yes ? ['ok', ['m'], 'new'] : ['declined/not-done', [], 'old']);
  }
});

test('§10.3 a person\'s own message goes, also straight after a step and through a delay', async t => {
  const page = await openSocket(t, '<button type="button">Plain</button><button id="s" type="button" hx-ws:send hx-trigger="click delay:100ms" hx-vals=\'{"mine":1}\' hx-handrail:confirm="Send?">Send</button>');
  assert.equal(codeOf(await act(page, press('Plain'))), 'ok');
  await page.click('#s');
  assert.deepEqual([await wire(page, 300), await asked(page)], [['mine'], 0]);
});
