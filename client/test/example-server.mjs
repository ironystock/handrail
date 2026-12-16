// The example server in ../examples/issues, run with `go run` for the test files that drive it, and a browser for them.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const hasGo = spawnSync('go', ['version']).status === 0;
export const options = { skip: hasGo ? false : 'go isn\'t installed, so the example server can\'t run' };
const isWindows = process.platform === 'win32';

/**
 * The directory the server reads hx-handrail.js from. With HANDRAIL_FILE=min it is one outside the repo that holds a copy
 * of hx-handrail.min.js under that name. The copy is replaced whole when it differs, because test files run at once,
 * and it is never deleted.
 */
const min = readFileSync(new URL('../hx-handrail.min.js', import.meta.url), 'utf8');
function clientDir() {
  if (process.env.HANDRAIL_FILE !== 'min') return '.';
  const dir = join(tmpdir(), 'handrail-test-min');
  const copy = join(dir, 'hx-handrail.js');
  mkdirSync(dir, { recursive: true });
  let old = null;
  try {
    old = readFileSync(copy, 'utf8');
  } catch { /* not there yet */ }
  if (old !== min) {
    writeFileSync(`${copy}.${process.pid}`, min);
    try {
      renameSync(`${copy}.${process.pid}`, copy);
    } catch (error) {
      // Another test file may have put the same copy there first, and Windows won't replace a file that is open.
      if (readFileSync(copy, 'utf8') !== min) throw error;
    }
  }
  return dir;
}

/** Starts the server, under the base path if one is given, and a browser. Gives { origin, browser, stop }. */
export async function startExample({ base = '' } = {}) {
  const args = ['run', '../examples/issues', '-addr', '127.0.0.1:0', '-client', clientDir(), '-test-reset', ...(base ? ['-base', base] : [])];
  const server = spawn('go', args, { cwd: fileURLToPath(new URL('../', import.meta.url)), detached: !isWindows });
  const origin = await new Promise((resolve, reject) => {
    let said = '';
    const hear = chunk => {
      said += chunk;
      const found = /issues example: (http:\S+)/.exec(said);
      if (found) resolve(new URL(found[1]).origin);
    };
    server.stdout.on('data', hear);
    server.stderr.on('data', hear);
    server.on('error', reject);
    server.on('exit', code => reject(new Error(`the example server stopped with ${code}: ${said}`)));
  });
  const wanted = process.env.HANDRAIL_BROWSER || 'msedge';
  const browser = await chromium.launch(wanted === 'chromium' ? {} : { channel: wanted });

  /** `go run` starts the server as a child of its own, so the whole tree is stopped. */
  const stop = async () => {
    await browser.close();
    if (server.exitCode !== null) return;
    // taskkill reports a failure when a child ends on its own meanwhile, so what counts is whether the server still answers.
    if (isWindows) spawnSync('taskkill', ['/T', '/F', '/PID', String(server.pid)]);
    else process.kill(-server.pid);
    await assert.rejects(fetch(origin), 'the example server is still running');
  };
  if (process.env.HANDRAIL_FILE === 'min' && await (await fetch(`${origin}${base}/js/hx-handrail.js`)).text() !== min) {
    await stop();
    assert.fail('the example server doesn\'t serve the minified file');
  }
  return { origin, browser, stop };
}

/** A person's click, with the mouse, at the middle of the element. */
export async function click(page, selector) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const { x, y, width, height } = await page.locator(selector).boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
}
