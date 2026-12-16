// The example server in ../examples/issues, run with `go run` for the test files that drive it, and a browser for them.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const hasGo = spawnSync('go', ['version']).status === 0;
export const options = { skip: hasGo ? false : 'go isn\'t installed, so the example server can\'t run' };
const isWindows = process.platform === 'win32';

/** Starts the server and a browser. Gives { origin, browser, stop }. */
export async function startExample() {
  const server = spawn('go', ['run', '../examples/issues', '-addr', '127.0.0.1:0', '-client', '.', '-test-reset'],
    { cwd: fileURLToPath(new URL('../', import.meta.url)), detached: !isWindows });
  const origin = await new Promise((resolve, reject) => {
    let said = '';
    const hear = chunk => {
      said += chunk;
      const found = /issues example: (http:\S+)/.exec(said);
      if (found) resolve(found[1]);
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
  return { origin, browser, stop };
}

/** A person's click, with the mouse, at the middle of the element. */
export async function click(page, selector) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const { x, y, width, height } = await page.locator(selector).boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
}
