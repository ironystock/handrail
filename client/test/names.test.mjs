// A field's name hides the member of its form that has the same name: form.matches is then the field, also for this script.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { act, answer, begin, openAsking, question, result, settled } from './acting.mjs';
import { controls, open, query } from './helpers.mjs';

const source = readFileSync(new URL('../hx-handrail.js', import.meta.url), 'utf8');
const read = [...new Set([...source.matchAll(/\.([a-z_]\w+)/gi)].map(([, name]) => name).concat('id', 'action', 'method', 'elements', 'title'))];

/** A browser's own form. htmx 4.0.2 itself fails on one with any of the three names left out below, and on more if it is htmx's. */
const form = (name, mark = '') => `<section aria-label="S"><form aria-label="Form ${name}" method="post" action="/${name}" ${mark}>
  <p>Text</p><input name="${name}" aria-label="Field ${name}"><button>Go ${name}</button></form></section>`;

test('§4.3, §5, §10 a form is read and guarded as any other, whatever its fields are called', async t => {
  let page = await open(t, '<form></form>');
  const names = await page.evaluate(all => all.filter(name => name in document.forms[0] && !['getAttribute', 'hasAttribute', 'dispatchEvent'].includes(name)), read);
  assert.ok(names.includes('matches') && names.includes('localName') && names.length > 25, names.join(' '));
  const expect = async (mark, change) => {
    page = await openAsking(t, names.map(name => form(name, mark)).join(''), { config: '{"handrail": {"limit": 1000}}' });
    const plain = [
      { kind: 'form', label: 'Form X', do: ['submit'] }, { kind: 'text', label: 'Field X', do: ['set'], type: 'text', value: '' },
      { kind: 'button', label: 'Go X', do: ['press'] }].map(one => ({ ...one, section: 'S', ...one.kind !== 'text' && { request: 'POST /X' }, ...change(one) }));
    const seen = (await controls(page)).map(({ ref, ...rest }) => rest);
    assert.deepEqual(seen, mark.includes('hidden') ? [] : names.flatMap(name => JSON.parse(JSON.stringify(plain).replaceAll('X', name))));
  };

  await expect('hx-handrail:hidden', () => ({}));
  await expect('hx-handrail:secret', ({ kind, label }) => ({ secret: true, label: kind === 'form' ? label : null,
    ...kind === 'text' ? { name: 'X' } : { request: 'POST [secret]' } }));
  await expect('', () => ({}));
  for (const name of names) {
    const done = await act(page, { do: 'set', label: `Field ${name}`, value: '1' }, { do: 'submit', label: `Form ${name}` });
    assert.deepEqual([done.ok, done.error], [true, undefined], name);
  }
  assert.deepEqual(await settled(page), names.map(name => `POST /${name} ${name}=1`));

  await expect('hx-handrail:confirm="Sure?"', ({ kind }) => kind === 'text' ? {} : { confirm: 'Sure?' });
  assert.equal((await query(page, { text: 'matches', section: 'S' })).total, 3);
  for (const [i, name] of names.entries()) {
    await begin(page, { do: 'press', label: `Go ${name}` });
    const { sentence, entries } = await question(page, i + 1);
    assert.deepEqual([sentence, entries.map(one => one.name)], ['Sure?', [name]]);
    await answer(page, i % 2 === 0);
    assert.equal((await result(page)).error?.code, i % 2 === 0 ? undefined : 'declined', name);
  }
  assert.deepEqual(await settled(page), names.filter((name, i) => i % 2 === 0).map(name => `POST /${name} ${name}=`));
});
