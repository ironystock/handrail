// A whole task on the example server in ../examples/issues, with its own page, script and confirm dialog (§10.3, §15.3).
// It needs Go. Nothing here is mocked: the agent calls act, and the person is Playwright's mouse and keyboard.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { act, assertOk, begin, codeOf, result } from './acting.mjs';

const hasGo = spawnSync('go', ['version']).status === 0;
const options = { skip: hasGo ? false : 'go isn\'t installed, so the example server can\'t run' };
const isWindows = process.platform === 'win32';

let server;
let origin;
let browser;
let page;
let problems;

/** `go run` starts the server as a child of its own, so the whole tree is stopped. */
async function stop() {
  if (!server || server.exitCode !== null) return;
  // taskkill reports a failure when a child ends on its own meanwhile, so what counts is whether the server still answers.
  if (isWindows) spawnSync('taskkill', ['/T', '/F', '/PID', String(server.pid)]);
  else process.kill(-server.pid);
  if (origin) await assert.rejects(fetch(origin), 'the example server is still running');
}

before(async () => {
  if (!hasGo) return;
  server = spawn('go', ['run', '../examples/issues', '-addr', '127.0.0.1:0', '-client', '.', '-test-reset'],
    { cwd: fileURLToPath(new URL('../', import.meta.url)), detached: !isWindows });
  origin = await new Promise((resolve, reject) => {
    let said = '';
    const hear = chunk => {
      said += chunk;
      const found = /issues example: (http:\S+)/.exec(said);
      if (found) resolve(found[1]);
    };
    server.stdout.on('data', hear);
    server.stderr.on('data', hear);
    server.on('error', reject);
    server.on('exit', code => reject(new Error(`the example server stopped with ${code}: ${said}`)));
  });
  const wanted = process.env.HANDRAIL_BROWSER || 'msedge';
  browser = await chromium.launch(wanted === 'chromium' ? {} : { channel: wanted });
});

after(async () => {
  await browser?.close();
  await stop();
});

beforeEach(async () => {
  if (!hasGo) return;
  assert.ok((await fetch(`${origin}/test/reset`, { method: 'POST' })).ok);
  page = await browser.newPage();
  problems = [];
  page.on('pageerror', error => problems.push(error.message));
  await page.goto(origin);
});

const press = (label, row) => ({ do: 'press', label, ...(row && { row }) });
const set = (label, value, more) => ({ do: 'set', label, value, ...more });
const FIRST = 'Example: sign-in page shows a blank error';
const SECOND = 'Example: explain how to export a report';

/** Waits for the example's dialog, and for what it says. */
async function dialog() {
  await page.locator('#confirm[open]').waitFor();
  return page.locator('#confirm').innerText();
}

/** A person's click, with the mouse, at the middle of the button. */
async function click(selector) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const { x, y, width, height } = await page.locator(selector).boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
}
/** The call's own requests. The activity list refreshes after each change, as a follow-up. */
const own = done => done.steps.flatMap(step => step.requests).filter(one => !one.followUp).map(one => `${one.method} ${one.path} ${one.status}`);
const activity = async () => (await page.evaluate(() => fetch('/activity').then(answer => answer.text())))
  .split('<li>').slice(1).map(line => line.replace(/<[^>]*>/g, '').trim());
const titles = () => page.locator('#issue-rows th').allInnerTexts();

test('a task of many steps: search, label, rename, create, settings', options, async () => {
  let done = await act(page,
    set('Search issues', 'report'), { do: 'expect', label: 'Rename', row: SECOND }, { do: 'expect', label: 'Rename', row: FIRST, state: 'absent' },
    set('Label', 'question', { row: SECOND }),
    press('Rename', SECOND), set('New title', 'Example: how to export a report'), press('Save title'),
    { do: 'expect', label: 'Label', row: 'Example: how to export a report', value: 'question' },
    press('Close', 'Example: how to export a report'));
  assertOk(done);
  assert.deepEqual(own(done), ['GET /issues 200', 'POST /issues/2/label 200', 'GET /issues/2/edit 200', 'POST /issues/2/title 200', 'POST /issues/2/close 200']);
  assert.equal(done.steps.flatMap(step => step.warnings ?? []).length, 0);

  done = await act(page, press('New issue'), set('Title', 'Example: made by an agent', { section: 'New issue' }), set('Description', 'Two\nlines'), set('Label', 'docs', { section: 'New issue' }),
    press('Create issue'), { do: 'expect', label: 'Create issue', state: 'absent' });
  assertOk(done);
  assert.equal(await page.evaluate(() => document.querySelector('dialog[open]')), null);
  assert.ok((await titles()).includes('Example: made by an agent'));

  done = await act(page, set('Project name', 'Example renamed'), set('Visibility', 'Public'), set('Weekly summary', true), press('Save settings'));
  assertOk(done);
  assert.equal(typeof done.steps[3].requests[0].result.message, 'string');
  assert.equal(await page.locator('#project-name').innerText(), 'Example renamed');
  assert.deepEqual(await page.evaluate(() => [...new FormData(document.getElementById('settings'))].map(String)),
    ['name,Example renamed', 'default_label,bug', 'visibility,public', 'weekly,on']);
  const log = await activity();
  assert.ok(log.length > 2 && log.every(line => line.endsWith('request says: agent')), log.join('\n'));
  assert.deepEqual(problems, []);
});

test('the server\'s 422 comes back as fields to correct', options, async () => {
  const done = await act(page, press('New issue'), set('Title', FIRST, { section: 'New issue' }), press('Create issue'));
  assert.equal(codeOf(done), 'http/not-done');
  assert.deepEqual(done.error.fields.map(({ label }) => label), ['Title']);
  assert.ok(done.error.fields[0].problem);
});

test('Delete: the dialog shows what will happen, and a person declines, then approves', options, async () => {
  await begin(page, press('Delete', SECOND), press('Close', FIRST));
  const words = await dialog();
  for (const part of ['Deletes #2', SECOND, 'DELETE /issues/2', 'an agent in this page']) assert.ok(words.includes(part), `${part} in ${words}`);
  // The agent can neither see the dialog nor press its button, and a script's click doesn't count.
  assert.deepEqual(await page.evaluate(() => { const { modal, controls } = htmx.handrail.snapshot(); return [modal, controls]; }), [{ hidden: true }, []]);
  assert.equal(codeOf(await act(page, press('Approve'))), 'busy/not-done');
  await page.evaluate(() => document.getElementById('confirm-yes').click());
  assert.equal(await page.locator('#confirm[open]').count(), 1);
  await click('#confirm-no');
  assert.equal(codeOf(await result(page)), 'declined/not-done');
  assert.ok((await titles()).includes(SECOND));
  assert.deepEqual(await activity(), ['Nothing yet.']);

  // Asking again straight away gets the same answer, without a dialog.
  assert.equal(codeOf(await act(page, press('Delete', SECOND))), 'declined/not-done');
  assert.equal(await page.locator('#confirm[open]').count(), 0);

  // The person touches the page and asks for it after all.
  await click('#issues-h');
  // The second half of a double-click meant for something else doesn't approve. The dialog's clock is 1.5 s ahead as it
  // opens, so that a slow machine can't make the first click a late one.
  await page.evaluate(() => { const now = performance.now.bind(performance); performance.now = () => now() + 1500; });
  await begin(page, press('Delete', SECOND), press('Close', FIRST));
  await dialog();
  await click('#confirm-yes');
  assert.equal(await page.locator('#confirm[open]').count(), 1, 'a click on Approve as the dialog opens counted');
  await page.waitForTimeout(2000);
  await click('#confirm-yes');
  const done = await result(page);
  assertOk(done);
  assert.deepEqual(own(done), ['DELETE /issues/2 200', 'POST /issues/1/close 200']);
  assert.equal(done.steps[0].requests[0].approvedBy, 'person');
  assert.ok(!(await titles()).includes(SECOND));
  const log = await activity();
  assert.deepEqual(log.map(line => line.replace(/\s+/g, ' ')), ['Closed #1 request says: agent', 'Deleted #2 request says: agent']);
});

test('Escape declines, and Enter on the dialog as it opens does too', options, async () => {
  for (const key of ['Escape', 'Enter']) {
    await begin(page, press('Delete', SECOND));
    await dialog();
    await page.keyboard.press(key);
    assert.equal(codeOf(await result(page)), 'declined/not-done', key);
    await click('#issues-h');
  }
  assert.deepEqual(await activity(), ['Nothing yet.']);
});

test('the server refuses Transfer ownership to an agent, and lets the person do it', options, async () => {
  const done = await act(page, set('New owner', 'Sam Example'), press('Transfer ownership'));
  assert.equal(codeOf(done), 'http/not-done');
  const [request] = done.steps[1].requests;
  assert.deepEqual([request.status, request.result], [403, { message: 'Ownership can only be transferred by a person.', code: 'person-only' }]);
  assert.match(await page.locator('#transfer').innerText(), /Owner: Alex Example/, 'the form is still there');
  await click('#transfer-save');
  await page.locator('#transfer strong', { hasText: 'Sam Example' }).waitFor();
  const log = await activity();
  assert.equal(log.length, 1);
  assert.ok(!log[0].includes('agent'), log[0]);
});

test('a person works on the page while an agent does', options, async () => {
  const marks = [];
  page.on('request', request => { if (request.method() === 'POST') marks.push([new URL(request.url()).pathname, request.headers()['hx-handrail'] ?? null]); });
  await begin(page, ...['docs', 'bug', 'feature', 'question'].flatMap(label => [set('Label', label, { row: FIRST }), set('Label', label, { row: SECOND })]));
  await page.locator('#issue-4-state').click();
  assertOk(await result(page));
  await page.locator('#issue-4 td', { hasText: 'Closed' }).waitFor();
  assert.deepEqual(marks.filter(([path]) => path === '/issues/4/close'), [['/issues/4/close', null]]);
  const agent = marks.filter(([path]) => path.endsWith('/label'));
  assert.ok(agent.length >= 7 && agent.every(([, mark]) => mark === 'agent'), JSON.stringify(marks));
});

test('following an issue\'s link leaves the page', options, async () => {
  await page.evaluate(label => { window.name = ''; htmx.handrail.act({ steps: [{ do: 'follow', label }] }).then(done => { window.name = JSON.stringify(done); }); }, FIRST);
  await page.waitForURL('**/issues/1');
  const done = JSON.parse(await page.evaluate(() => window.name));
  assertOk(done);
  assert.equal(done.navigating, `${origin}/issues/1`);
});
