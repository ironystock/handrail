// The committed recording of the demo, examples/issues/recording/demo.json, is what the example does now: recording
// it again on the real server gives the same bytes. example-replay.test.mjs plays it back.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { options } from './example-server.mjs';
import { record } from './recorder.mjs';
import { FILE, stable } from './recording.mjs';

test('the recording of the demo is up to date', options, async () => {
  const now = stable(await record()).split('\n');
  const committed = readFileSync(FILE, 'utf8').split('\n');
  const line = now.findIndex((text, i) => text !== committed[i]);
  assert.ok(line < 0 && now.length === committed.length, 'examples/issues/recording/demo.json is out of date. '
    + `Run \`npm run record\` in client/ and commit the file. The first difference is on line ${line + 1}:\n`
    + `  committed: ${committed[line]}\n  now:       ${now[line]}`);
});
