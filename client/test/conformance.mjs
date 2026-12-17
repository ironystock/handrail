// Runs the language-neutral conformance cases of spec §20 (spec/conformance/) against this client, one node:test test
// per case. HANDRAIL_FILE and HANDRAIL_BROWSER mean what they mean in helpers.mjs.
import { chromium } from 'playwright-core';
import { registerCases } from '../../spec/conformance/runner/node-test.mjs';

if (![undefined, '', 'min'].includes(process.env.HANDRAIL_FILE)) throw new Error('HANDRAIL_FILE is min or unset');
const isMin = process.env.HANDRAIL_FILE === 'min';

/** Registers the cases in spec/conformance/cases/<name>.json. */
export const conformance = (...names) => registerCases({
  files: names.map(name => new URL(`../../spec/conformance/cases/${name}.json`, import.meta.url)),
  chromium,
  client: new URL(isMin ? '../hx-handrail.min.js' : '../hx-handrail.js', import.meta.url),
  htmx: new URL('../node_modules/htmx.org/dist/htmx.js', import.meta.url),
  // An installed Edge by default. CI sets HANDRAIL_BROWSER=chromium for the one playwright-core installs.
  channel: process.env.HANDRAIL_BROWSER || 'msedge',
  level: 2
});
