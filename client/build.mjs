// Joins src/*.js into hx-handrail.js, the one file people load.
//
//   node build.mjs           write hx-handrail.js
//   node build.mjs --check   fail if hx-handrail.js isn't what the sources give
//
// It writes that one file and deletes nothing.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = new URL('./', import.meta.url);
const target = new URL('hx-handrail.js', here);
const read = url => readFileSync(url, 'utf8').replace(/\r\n/g, '\n');

/**
 * The joined script. `extra` is a list of { name, text } fragments to join as if they were in src/. The tests use it to
 * reach functions that the released file doesn't expose.
 */
export function join(extra = []) {
  const { version, license } = JSON.parse(read(new URL('package.json', here)));
  const fragments = readdirSync(new URL('src/', here)).filter(name => /^\d\d-[a-z]+\.js$/.test(name))
    .map(name => ({ name, text: read(new URL(`src/${name}`, here)) }))
    .concat(extra)
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const body = fragments.map(({ text }) => text.trim()).join('\n\n')
    .replace('__VERSION__', version);
  const script = `/*! hx-handrail ${version} | ${license} */\n`
    + '// Built from client/src by client/build.mjs. Edit the sources, not this file.\n'
    + `(() => {\n  'use strict';\n\n${body}\n})();\n`;
  verify(script);
  return script;
}

/** The file must parse as a classic script, and hold nothing that a `script-src 'self'` policy would stop. */
function verify(script) {
  new vm.Script(script, { filename: 'hx-handrail.js' });
  const banned = /\beval\s*\(|\bnew\s+Function\b|^\s*(import|export)\b/m.exec(script);
  if (banned) throw new Error(`not allowed in the client: ${banned[0].trim()}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const script = join();
  if (process.argv.includes('--check')) {
    let committed = null;
    try {
      committed = read(target);
    } catch { /* missing counts as stale */ }
    if (committed !== script) {
      console.error('hx-handrail.js is stale. Run: npm run build');
      process.exit(1);
    }
    console.log('hx-handrail.js is up to date.');
  } else {
    writeFileSync(target, script);
    console.log(`hx-handrail.js: ${script.split('\n').length - 1} lines, ${Buffer.byteLength(script)} bytes`);
  }
}
