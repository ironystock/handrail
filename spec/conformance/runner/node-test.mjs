// Registers one node:test test per case, for a test file of a client's own suite. One browser and one server serve all
// the cases of the file, one case at a time. A case the runner can't meet is reported as skipped, never as passed.
//
//   import { chromium } from 'playwright-core';
//   registerCases({ files: [url], chromium, client, htmx, channel, level });
import { after, before, test } from 'node:test';
import { loadCases } from './load.mjs';
import { createRunner } from './index.mjs';

export function registerCases({ files, ...options }) {
  let runner;
  before(async () => { runner = await createRunner(options); });
  after(() => runner?.close());
  for (const file of files) {
    for (const one of loadCases(file)) {
      test(`${one.sections.join(', ')} ${one.name}`, async t => {
        const { status, reason } = await runner.run(one);
        if (status === 'skipped') t.skip(reason);
        else if (status === 'failed') throw new Error(reason);
      });
    }
  }
}
