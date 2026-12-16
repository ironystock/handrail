// Joins src/*.js into hx-handrail.js, the one file people load, and minifies that into hx-handrail.min.js.
//
//   node build.mjs           write hx-handrail.js and hx-handrail.min.js
//   node build.mjs --check   fail if either isn't what the sources give
//
// It writes those two files and deletes nothing. esbuild, a dev dependency, only minifies: it doesn't bundle, and it
// doesn't lower the syntax.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { transformSync } from 'esbuild';

const here = new URL('./', import.meta.url);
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
  verify(script, 'hx-handrail.js');
  return script;
}

/** The same script, minified. The banner stays, and the result is still a classic script with no build of its own. */
export function minify(script) {
  const { code } = transformSync(script, { minify: true, legalComments: 'inline', sourcefile: 'hx-handrail.js' });
  const banner = script.slice(0, script.indexOf('*/') + 2);
  if (!code.startsWith(banner)) throw new Error('the minified file lost its banner');
  verify(code, 'hx-handrail.min.js');
  return code;
}

/** The file must parse as a classic script, and hold nothing that a `script-src 'self'` policy would stop. */
function verify(script, filename) {
  new vm.Script(script, { filename });
  const banned = /\beval\s*\(|\bnew\s+Function\b|^\s*(import|export)\b/m.exec(script);
  if (banned) throw new Error(`not allowed in the client: ${banned[0].trim()}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const script = join();
  const files = { 'hx-handrail.js': script, 'hx-handrail.min.js': minify(script) };
  if (process.argv.includes('--check')) {
    const stale = Object.keys(files).filter(name => {
      try {
        return read(new URL(name, here)) !== files[name];
      } catch {
        return true; // missing counts as stale
      }
    });
    if (stale.length) {
      console.error(`${stale.join(' and ')} ${stale.length > 1 ? 'are' : 'is'} stale. Run: npm run build`);
      process.exit(1);
    }
    console.log(`${Object.keys(files).join(' and ')} are up to date.`);
  } else {
    for (const [name, text] of Object.entries(files)) {
      writeFileSync(new URL(name, here), text);
      console.log(`${name}: ${text.split('\n').length - 1} lines, ${Buffer.byteLength(text)} bytes`);
    }
  }
}
