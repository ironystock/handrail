// npm run record: records the demo again and rewrites examples/issues/recording/demo.json.
// npm run record:check (or --check): records it and only compares, exiting 1 if the file differs.
// Needs Go and a browser, as the example's tests do (HANDRAIL_BROWSER, HANDRAIL_FILE).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { record } from './recorder.mjs';
import { FILE, stable } from './recording.mjs';

const check = process.argv.includes('--check');
const text = stable(await record());
let old = null;
try {
  old = readFileSync(FILE, 'utf8');
} catch { /* not recorded yet */ }
if (check) {
  if (old !== text) {
    console.error(`${fileURLToPath(FILE)} is not what the demo does now. Run \`npm run record\` in client/ and commit it.`);
    process.exit(1);
  }
  console.log('The recording is up to date.');
} else {
  writeFileSync(FILE, text);
  console.log(old === text ? 'The recording was already up to date.' : `Wrote ${fileURLToPath(FILE)}.`);
}
