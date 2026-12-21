// The handrail conformance runner (format handrail-conformance/1). It serves each case's page under
// `script-src 'self'`, drives a browser through Playwright, and reports each case as passed, failed or skipped.
//
//   const runner = await createRunner({ chromium, client, htmx });
//   const { status, reason } = await runner.run(oneCase);
//   await runner.close();
//
// `chromium` is playwright-core's, passed in so that this file has no dependency of its own. `client` and `htmx` are
// the paths of the files under test. `channel` is a Playwright channel such as 'msedge', or 'chromium' for the browser
// that Playwright installs. `level` is the highest conformance level the client claims (spec §3.1). `slow: false` skips
// the cases that have to wait for seconds.
import { PAGE, startServer } from './server.mjs';
import { runStep } from './steps.mjs';
import { expand, splitConfig } from './text.mjs';

/** What a case can require, and whether this runner meets it, with a client of this level in this browser. */
const REQUIREMENTS = {
  'level-1': ({ level }) => level >= 1,
  'level-2': ({ level }) => level >= 2,
  'trusted-input': () => true,
  'latin1-headers': () => true,
  slow: ({ slow }) => slow,
  'navigation-source': ({ hasNavigationSource }) => hasNavigationSource
};

const attribute = text => text.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;');
const script = (src, setup) =>
  `<script src="${src}"${setup === undefined ? '' : ` data-setup='${attribute(JSON.stringify(setup))}'`}></script>`;

/** The case page. Only external scripts: the shared ones get their setup as data on the tag. */
export function pageOf(one) {
  let meta = '';
  let tagged = {};
  if (typeof one.config === 'string') meta = one.config;
  else if (one.config) {
    const [plain, rest] = splitConfig(one.config);
    meta = JSON.stringify(plain);
    tagged = rest;
  }
  const scripts = one.scripts ?? {};
  const head = [
    '<meta charset="utf-8"><title>Conformance case</title>',
    meta ? `<meta name="htmx-config" content='${attribute(meta)}'>` : '',
    'model-context' in scripts ? script('/conformance/model-context.js', scripts['model-context']) : '',
    script('/htmx.js'),
    script('/conformance/functions.js'),
    script('/conformance/actions.js'),
    script('/conformance/harness.js', Object.keys(tagged).length ? { config: tagged } : undefined),
    script('/hx-handrail.js'),
    'wiring' in scripts ? script('/conformance/wiring.js', scripts.wiring) : ''
  ].join('');
  return `<!DOCTYPE html><html lang="en"><head>${head}</head><body>${expand(one.page ?? '', one.templates)}</body></html>`;
}

export async function createRunner({ chromium, client, htmx, channel = 'msedge', level = 2, slow = true }) {
  const server = await startServer({ client, htmx });
  const browser = await chromium.launch(channel === 'chromium' ? {} : { channel });
  const blank = await browser.newPage();
  const hasNavigationSource = await blank.evaluate(() => typeof NavigateEvent === 'function' && 'sourceElement' in NavigateEvent.prototype);
  await blank.close();
  const met = need => Object.hasOwn(REQUIREMENTS, need) && REQUIREMENTS[need]({ level, slow, hasNavigationSource });

  /** { status: 'passed' } or { status: 'failed', reason } or { status: 'skipped', reason }. */
  async function run(one) {
    const unmet = one.requires.filter(need => !met(need));
    if (unmet.length) return { status: 'skipped', reason: `this runner can't meet: ${unmet.join(', ')}` };
    const now = server.begin(pageOf(one), one);
    const page = await browser.newPage();
    const problems = now.problems;
    page.on('pageerror', error => problems.push(`threw: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') problems.push(`logged: ${message.text()}`); });
    await page.addInitScript(() => {
      window.cspViolations = [];
      document.addEventListener('securitypolicyviolation', event => {
        window.cspViolations.push(`CSP: ${event.violatedDirective} ${event.blockedURI}`);
      });
    });
    const captured = new Map();
    let failure = null;
    try {
      await page.goto(server.origin + PAGE);
      for (const [i, step] of one.steps.entries()) await runStep({ page, server, now, step, captured }, i + 1);
    } catch (error) {
      failure = error.message;
    }
    problems.push(...await page.evaluate(() => [...window.cspViolations ?? [], ...window.handrailConformance?.unheard() ?? []]).catch(() => []));
    await page.close();
    server.end();
    const tolerated = one.tolerate ? new RegExp(one.tolerate, 'u') : null;
    const left = problems.filter(text => /conformance:|^server:/u.test(text) || !tolerated?.test(text));
    if (!failure && left.length) failure = `the page had problems: ${left.join('; ')}`;
    return failure ? { status: 'failed', reason: failure } : { status: 'passed' };
  }

  return {
    run,
    async close() {
      await browser.close();
      await server.close();
    }
  };
}
