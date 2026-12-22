#!/usr/bin/env node
// Runs conformance cases against any client file, outside a test framework.
//
//   node spec/conformance/runner/cli.mjs --client path/to/client.js --htmx path/to/htmx.js
//     [--channel msedge|chromium|chrome] [--level 2] [--skip-slow] [case files…]
//
// With no case files it runs every file in spec/conformance/cases/. playwright-core is looked up from the current
// directory, then from the htmx file's, so it can come from the project under test. The exit code is 1 if any case
// failed. Skipped cases are listed, and don't count as passed.
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createRunner } from './index.mjs';
import { loadCases } from './load.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { client: { type: 'string' }, htmx: { type: 'string' }, channel: { type: 'string', default: 'msedge' }, level: { type: 'string', default: '2' },
    'skip-slow': { type: 'boolean', default: false } }
});
if (!values.client || !values.htmx) {
  console.error('Usage: cli.mjs --client <file> --htmx <file> [--channel msedge] [--level 2] [--skip-slow] [case files…]');
  process.exit(2);
}

function playwright() {
  for (const from of [join(process.cwd(), 'x.js'), resolve(values.htmx)]) {
    try {
      return createRequire(from)('playwright-core');
    } catch { /* try the next place */ }
  }
  console.error('playwright-core was not found from the current directory or the htmx file. Install it there.');
  process.exit(2);
}

const casesDir = new URL('../cases/', import.meta.url);
const files = positionals.length ? positionals.map(file => resolve(file))
  : readdirSync(casesDir).filter(name => name.endsWith('.json')).sort().map(name => new URL(name, casesDir));
let cases;
try {
  cases = files.flatMap(file => loadCases(file));
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
const runner = await createRunner({ chromium: playwright().chromium, client: resolve(values.client), htmx: resolve(values.htmx),
  channel: values.channel, level: Number(values.level), slow: !values['skip-slow'] });
const counts = { passed: 0, failed: 0, skipped: 0 };
try {
  for (const one of cases) {
    const { status, reason } = await runner.run(one);
    counts[status] += 1;
    console.log(`${status.toUpperCase().padEnd(7)} ${one.sections.join(', ')} ${one.name}${reason ? `\n        ${reason}` : ''}`);
  }
} finally {
  await runner.close();
}
console.log(`\n${counts.passed} passed, ${counts.failed} failed, ${counts.skipped} skipped`);
process.exitCode = counts.failed ? 1 : 0;
