import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { join, minify } from '../build.mjs';
import { build, isMin, labels, open, query, snapshot } from './helpers.mjs';

const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const { version } = JSON.parse(file('../package.json'));

/** The JSON block in the spec that defines a tool. */
const specTool = name => [...file('../../spec/spec.md').matchAll(/```json\r?\n([\s\S]*?)```/g)]
  .map(([, json]) => json).filter(json => json.includes(`"name": "${name}"`)).map(json => JSON.parse(json))[0];

test('build: the committed file is what the sources give, twice over, with LF and a banner', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../build.mjs', import.meta.url)), '--check']);
  const script = join();
  assert.equal(script, join());
  assert.ok(!script.includes('\r'));
  assert.ok(script.startsWith(`/*! hx-handrail ${version} | MIT */\n`));
  assert.ok(!script.includes('__VERSION__'));
});

test('build: the minified file is the same script minified, with LF and the banner', () => {
  const min = minify(join());
  assert.equal(min, minify(join()));
  assert.equal(min, file('../hx-handrail.min.js').replace(/\r\n/g, '\n'));
  assert.ok(!min.includes('\r'));
  assert.ok(min.startsWith(`/*! hx-handrail ${version} | MIT */`));
});

test('harness: /hx-handrail.js is the file under test, the minified one with HANDRAIL_FILE=min', async t => {
  const page = await open(t, '');
  const served = await page.evaluate(() => fetch('/hx-handrail.js').then(response => response.text()));
  assert.equal(served, file(isMin ? '../hx-handrail.min.js' : '../hx-handrail.js'));
});

test('build: refuses what the CSP would stop (§4.2)', () => {
  assert.throws(() => join([{ name: '98-bad.js', text: 'eval("1");' }]), /not allowed/);
  assert.throws(() => join([{ name: '98-bad.js', text: 'const f = new Function("1");' }]), /not allowed/);
  assert.throws(() => join([{ name: '98-bad.js', text: 'const = 1;' }]), SyntaxError);
});

test('harness: the CSP is enforced, so every other test also runs under it (§4.2)', async t => {
  const page = await open(t, '<script>window.inlineRan = true</script>', { allow: /CSP|Content Security Policy/ });
  assert.equal(await page.evaluate(() => window.inlineRan), undefined);
  assert.equal(await page.evaluate(() => window.cspViolations.length), 1);
});

test('§3.2 spec and version', async t => {
  const page = await open(t, '');
  assert.deepEqual(await page.evaluate(() => [htmx.handrail.spec, htmx.handrail.version]), [1, version]);
});

test('§4.2 does nothing at all when the extensions list leaves it out', async t => {
  const page = await open(t, '<button>Save</button>', { config: '{"extensions": "other"}' });
  assert.equal(await page.evaluate(() => 'handrail' in htmx), false);
});

test('§4.2 registers when the extensions list names it', async t => {
  const page = await open(t, '<button>Save</button>', { config: '{"extensions": "other, handrail"}' });
  assert.deepEqual(await labels(page), ['Save']);
});

test('§4.2 loading twice changes nothing', async t => {
  const page = await open(t, '<button>Save</button>');
  const same = await page.evaluate(async () => {
    const first = htmx.handrail;
    const before = first.snapshot();
    const script = document.createElement('script');
    script.src = '/hx-handrail.js';
    await new Promise(done => { script.onload = done; document.head.append(script); });
    return [htmx.handrail === first, JSON.stringify(first.snapshot()) === JSON.stringify(before)];
  });
  assert.deepEqual(same, [true, true]);
});

test('§4.2 a hook that throws does not stop htmx or the other hooks', async t => {
  const script = build([{ name: '98-throw.js', text: `
    onHook('htmx_finally_request', () => { throw new Error('hook failed'); });
    onHook('htmx_finally_request', () => { window.second = (window.second ?? 0) + 1; });` }]);
  const page = await open(t, '<button hx-get="/x" hx-target="#t">Go</button><p id="t"></p>',
    { handrail: false, scripts: { '/broken.js': script }, routes: { '/x': 'Done' }, allow: /hook failed/ });
  for (const count of [1, 2]) { // the second press works only if the first one's queue was freed
    await page.click('button');
    await page.waitForFunction(n => window.second === n, count);
  }
  assert.equal(await page.textContent('#t'), 'Done');
});

test('§4.2 without htmx it warns and does not throw', async t => {
  const page = await open(t, '', { htmx: false });
  assert.equal(await page.evaluate(() => typeof window.htmx), 'undefined');
});

test('§4.4 limit: snapshot lists that many and counts the rest; a bad value counts as the default', async t => {
  const body = Array.from({ length: 103 }, (_, i) => `<button>B${i}</button>`).join('');
  for (const [config, count] of [['{"handrail": {"limit": 5}}', 5], ['handrail.limit:7', 7], ['{}', 100],
    ['{"handrail": {"limit": 0}}', 100], ['{"handrail": {"limit": -3}}', 100], ['{"handrail": {"limit": "x"}}', 100]]) {
    const page = await open(t, body, { config });
    const { controls, more } = await snapshot(page);
    assert.deepEqual([controls.length, more], [count, 103 - count], config);
    assert.deepEqual(controls.slice(0, 3).map(c => c.label), ['B0', 'B1', 'B2']);
  }
});

test('§4.5 only members that are built exist, and the API object is frozen', async t => {
  const page = await open(t, '');
  assert.deepEqual(await page.evaluate(() => Object.keys(htmx.handrail).sort()),
    ['act', 'call', 'publish', 'query', 'snapshot', 'spec', 'tools', 'use', 'version']);
  assert.equal(await page.evaluate(() => Object.isFrozen(htmx.handrail)), true);
});

test('§4.5, §7 tools is a fresh copy, and equals the definitions in the spec', async t => {
  const page = await open(t, '');
  const tools = await page.evaluate(() => {
    htmx.handrail.tools[0].name = 'changed';
    return htmx.handrail.tools;
  });
  assert.deepEqual(tools, ['snapshot', 'query', 'act'].map(name => specTool(`handrail_${name}`)));
});

test('§4.5 use stores rules, drops ruleApproval when allow is set without it, and rejects nonsense', async t => {
  const page = await open(t, '', { exposed: true });
  const seen = await page.evaluate(() => {
    const { use, internals } = htmx.handrail;
    const state = () => [typeof internals.settings.allow, typeof internals.settings.confirm,
      internals.settings.ruleApproval];
    const out = [];
    use({ allow: () => true, ruleApproval: true });
    out.push(state());
    use({ confirm: async () => true });
    out.push(state());
    use({ allow: () => true });
    out.push(state());
    for (const bad of [{ alow: () => false }, { allow: 'yes' }, { ruleApproval: 'approve' }]) {
      try { use(bad); out.push('accepted'); } catch (error) { out.push(error.name); }
    }
    return out;
  });
  assert.deepEqual(seen, [['function', 'object', true], ['function', 'function', true],
    ['function', 'function', false], 'TypeError', 'TypeError', 'TypeError']);
});

test('§7.1 snapshot: url without query or fragment, title, messages, waitingFor', async t => {
  const page = await open(t, `<button>Save</button>
    <p role="status">Saved.   Twice.</p><div aria-live="polite">Outer <span role="alert">inner</span></div>
    <p role="alert"></p><p role="status" hidden>Invisible</p><p aria-live="off">Off</p>
    <p role="status">${'x'.repeat(600)}</p>`, { path: '/page?token=abc#part' });
  const result = await snapshot(page);
  assert.deepEqual(Object.keys(result), ['url', 'title', 'modal', 'controls', 'more', 'messages', 'waitingFor']);
  assert.equal(result.waitingFor, null);
  assert.match(result.url, /^http:\/\/127\.0\.0\.1:\d+\/page$/);
  assert.deepEqual([result.title, result.modal, result.more], ['Test page', null, 0]);
  assert.deepEqual(result.messages, ['Saved. Twice.', 'Outer inner', 'x'.repeat(500)]);
});

test('§7.1 at most 10 messages', async t => {
  const page = await open(t, '<p role="status">One</p>'.repeat(12));
  assert.equal((await snapshot(page)).messages.length, 10);
});

test('§7.2 each searched text is normalized once for a search, however many there are', async t => {
  const page = await open(t, `<section aria-label="Team"><table>${'<tr><th scope="row">Sam</th><td><button>Edit</button></td></tr>'.repeat(12)}</table></section><button>+</button><button>−</button>`);
  const [total, counts] = await page.evaluate(() => {
    const counted = { 'edit!': 0, 'sam!': 0, 'team!': 0 };
    const { normalize } = String.prototype;
    String.prototype.normalize = function (form) {
      if (this in counted) counted[this] += 1;
      return normalize.call(this, form);
    };
    const { total } = htmx.handrail.query({ text: 'edit!', row: 'sam!', section: 'team!' });
    return [total, Object.values(counted)];
  });
  assert.deepEqual([total, counts], [12, [1, 1, 1]]);
  assert.equal((await query(page, { text: '+' })).total, 1, 'a text with no letters matches only itself');
});

test('§7.2 query by text, row, section and kind', async t => {
  const page = await open(t, `
    <section aria-label="Project members"><table>
      <tr><th scope="row">Sam Example</th><td><button>Remove</button></td></tr>
      <tr><th scope="row">Alex Example</th><td><button>Remove</button><a href="/a">Profile page</a></td></tr>
    </table></section>
    <label>Country <select><option>France</option><option>New Zealand</option></select></label>`);
  const found = async input => (await query(page, input)).controls.map(c => `${c.label}/${c.row ?? '-'}`);
  assert.deepEqual(await found({ text: 'remove' }), ['Remove/Sam Example', 'Remove/Alex Example']);
  assert.deepEqual(await found({ text: 'sam' }), ['Remove/Sam Example']);
  assert.deepEqual(await found({ text: 'zealand' }), ['Country/-']);
  assert.deepEqual(await found({ text: 'zea' }), [], 'whole words only');
  assert.deepEqual(await found({ row: 'alex' }), ['Remove/Alex Example', 'Profile page/Alex Example']);
  assert.deepEqual(await found({ section: 'members', kind: 'link' }), ['Profile page/Alex Example']);
  assert.deepEqual(await found({ text: 'remove', row: 'alex' }), ['Remove/Alex Example']);
  assert.deepEqual(await found({ text: '  ' }), await found({}), 'a blank text is no filter');
  assert.equal((await query(page, undefined)).total, 4);
});

test('§7.2 pages of 50', async t => {
  const page = await open(t, Array.from({ length: 120 }, (_, i) => `<button>Row ${i}</button>`).join(''));
  const seen = [];
  for (const [from, count, next] of [[0, 50, 50], [50, 50, 100], [100, 20, null], [500, 0, null]]) {
    const result = await query(page, { text: 'row', from });
    assert.deepEqual([result.controls.length, result.total, result.next], [count, 120, next]);
    seen.push(...result.controls.map(c => c.ref));
  }
  assert.equal(new Set(seen).size, 120);
});

test('§7.2 an option past the first 20 is included when it is what matched', async t => {
  const options = Array.from({ length: 30 }, (_, i) => `<option value="${i}">Choice ${i}</option>`).join('');
  const page = await open(t, `<label>Pick <select>${options}</select></label>`);
  const [plain] = (await query(page, { text: 'pick' })).controls;
  assert.deepEqual([plain.options.length, plain.optionCount], [20, 30]);
  const [found] = (await query(page, { text: 'choice 27' })).controls;
  assert.deepEqual([found.options.length, found.optionCount, found.options[20]],
    [21, 30, { label: 'Choice 27', value: '27' }]);
});

test('§7.2, §11.2 a malformed query returns an error and never throws', async t => {
  const page = await open(t, '<button>Save</button>');
  for (const input of [null, 'save', [], { text: 1 }, { from: -1 }, { from: 1.5 }, { from: '2' }, { label: 'Save' }]) {
    const result = await query(page, input);
    assert.deepEqual([result.controls, result.total, result.next, result.error.code, result.error.outcome],
      [[], 0, null, 'bad-call', 'not-done'], JSON.stringify(input));
  }
  assert.equal(await page.evaluate(() => htmx.handrail.query({ text: 'save', row: undefined, other: undefined }).total), 1, 'undefined is as good as absent');
});

test('§7.2 snapshot and query change nothing on the page and fire no events', async t => {
  const page = await open(t, `<form><label>Name <input required name="n" aria-describedby="e"></label><p id="e">Bad</p>
    <button>Save</button></form><button hx-get="/x">Load</button><details><summary>More</summary></details>`);
  const seen = await page.evaluate(async () => {
    const events = [];
    for (const name of ['invalid', 'focusin', 'input', 'change', 'toggle', 'click']) {
      window.addEventListener(name, event => events.push(event.type), true);
    }
    const observer = new MutationObserver(() => {});
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    htmx.handrail.snapshot();
    htmx.handrail.query({ text: 'name' });
    await new Promise(done => setTimeout(done, 30));
    return [events, observer.takeRecords().length, document.activeElement === document.body];
  });
  assert.deepEqual(seen, [[], 0, true]);
});
