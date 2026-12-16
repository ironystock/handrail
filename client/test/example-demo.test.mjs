// The example's demo page (GET /demo), end to end on the real server: the scripted agent in demo-agent.js calls the tools
// that handrail registered with the W3C WebMCP polyfill, and the person is Playwright's mouse. Nothing is mocked. Which
// document.modelContext the page used is read from the page, not assumed: the polyfill says nothing about support.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { click, hasGo, options, startExample } from './example-server.mjs';

let example;
let page;
let problems;
/** [method, path, HX-Handrail] of each request the page sent, except scripts and styles. */
let sent;

before(async () => {
  if (hasGo) example = await startExample();
});

after(() => example?.stop());

beforeEach(async () => {
  if (!hasGo) return;
  assert.ok((await fetch(`${example.origin}/test/reset`, { method: 'POST' })).ok);
  page = await example.browser.newPage();
  problems = [];
  sent = [];
  page.on('pageerror', error => problems.push(`threw: ${error.message}`));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(`${message.type()}: ${message.text()}`); });
  page.on('request', request => {
    if (['script', 'stylesheet', 'document'].includes(request.resourceType())) return;
    sent.push([request.method(), new URL(request.url()).pathname, request.headers()['hx-handrail'] ?? null]);
  });
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', event => {
    console.error(`CSP: ${event.violatedDirective} ${event.blockedURI}`);
  }));
});

const NEW = 'Example: filed by the scripted agent';
const transcript = () => page.locator('#demo-transcript > li > p').allInnerTexts();
const titles = () => page.locator('#issue-rows th').allInnerTexts();
const toolNames = () => page.evaluate(async () => (await document.modelContext.getTools()).map(tool => tool.name).sort());
const activity = async () => (await page.evaluate(() => fetch('/activity').then(answer => answer.text())))
  .split('<li>').slice(1).map(line => line.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());
const writes = () => sent.filter(([method, path]) => method !== 'GET' || path === '/transfer');

/** Opens the demo, checks which WebMCP it says it uses, and presses Run with the mouse. */
async function run() {
  await page.goto(`${example.origin}/`);
  const native = await page.evaluate(() => 'modelContext' in document);
  await page.goto(`${example.origin}/demo`);
  await page.locator('#demo-run:not([disabled])').waitFor();
  assert.equal(await page.locator('#demo').getAttribute('data-api'), native ? 'browser' : 'polyfill');
  assert.match(await page.locator('#demo-api').innerText(), native ? /browser's own/ : /W3C WebMCP polyfill 0\.2\.2/);
  assert.deepEqual(await toolNames(), ['close_issue', 'handrail_act', 'handrail_query', 'handrail_snapshot']);
  await click(page, '#demo-run');
  await page.locator('#confirm[open]').waitFor();
  const words = (await page.locator('#confirm').innerText()).replace(/\s+/g, ' ');
  for (const part of [`Deletes #6, “${NEW}”`, 'DELETE /issues/6', 'an agent in the browser']) assert.ok(words.includes(part), `${part} in ${words}`);
  assert.match((await transcript()).at(-1), /Waiting for you/);
  await page.waitForTimeout(800); // the dialog ignores a click in its first half second
}

/** Waits for the script to finish, and gives the transcript. */
async function finished() {
  await page.locator('#demo-run', { hasText: 'Reset the example' }).waitFor();
  return transcript();
}

test('the scripted agent runs its task through WebMCP, and a person approves the delete', options, async () => {
  await run();
  await click(page, '#confirm-yes');
  const lines = await finished();
  assert.equal(lines.length, 8, lines.join('\n'));
  assert.equal(lines[0], '4 tools: close_issue, handrail_act, handrail_query, handrail_snapshot.'); // create_issue is in the closed dialog
  assert.match(lines[1], /^Sees \d+ controls/);
  assert.equal(lines[2], 'Done. Sent nothing.');
  assert.equal(lines[3], 'Done. Sent POST /issues 200.');
  assert.equal(lines[4], 'Done. Sent POST /issues/3/close 200.');
  assert.equal(lines[5], 'Done. Sent DELETE /issues/6 200, approved by the person.');
  assert.match(lines[6], /^Not done \(refused\): The page's rule doesn't permit it/);
  assert.equal(lines[7], 'Deleted #6 request says: agent | Closed #3 request says: agent | Created #6 request says: agent');

  // What reached the server: each write claimed to be an agent's, and the refused transfer was never sent.
  assert.deepEqual(writes(), [['POST', '/issues', 'agent'], ['POST', '/issues/3/close', 'agent'], ['DELETE', '/issues/6', 'agent']]);
  assert.deepEqual(await activity(), ['Deleted #6 request says: agent', 'Closed #3 request says: agent', 'Created #6 request says: agent']);
  assert.ok(!(await titles()).includes(NEW));
  assert.match(await page.locator('#issue-3').innerText(), /Closed/);
  assert.match(await page.locator('#transfer').innerText(), /Owner: Alex Example/);
  // The New issue dialog is closed again, so create_issue is withdrawn; #3 has Reopen now, which is no tool.
  assert.deepEqual(await toolNames(), ['close_issue', 'handrail_act', 'handrail_query', 'handrail_snapshot']);
  // The agent never saw the demo panel: the snapshot leaves it out.
  const snapshot = JSON.parse(await page.locator('#demo-transcript details pre').first().textContent());
  assert.ok(!JSON.stringify(snapshot).includes('Run the scripted agent'));
  assert.deepEqual(problems, []);
});

test('the person declines, the script goes on, and Reset puts the seed back', options, async () => {
  await run();
  await click(page, '#confirm-no');
  const lines = await finished();
  assert.match(lines[5], /^Not done \(declined\)/);
  assert.match(lines[6], /^Not done \(refused\)/);
  assert.deepEqual(writes(), [['POST', '/issues', 'agent'], ['POST', '/issues/3/close', 'agent']]);
  assert.ok((await titles()).includes(NEW));

  await click(page, '#demo form button');
  await page.locator('#demo-run:not([disabled])').waitFor();
  assert.equal(await page.locator('#demo-transcript > li').count(), 0);
  assert.equal((await titles()).length, 5);
  assert.deepEqual(await activity(), ['Nothing yet.']);
  assert.deepEqual(problems, []);
});

test('the home page loads no polyfill, and without WebMCP publishes nothing', options, async () => {
  await page.goto(`${example.origin}/`);
  const native = await page.evaluate(() => 'modelContext' in document);
  assert.equal(await page.locator('script[src*="polyfill"], script[src*="demo-agent"]').count(), 0);
  assert.equal(await page.evaluate(() => window.issuesPublished === undefined), !native);
  assert.equal(await page.locator('#new-form[hx-handrail\\:tool="create_issue"]').count(), 1);
  assert.deepEqual(problems, []);
});
