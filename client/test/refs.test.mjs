import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, controls, open, resolve, swap } from './helpers.mjs';

const table = (people, { ids = false, style = '' } = {}) => people.map(([n, name]) =>
  `<tr${ids ? ` id="m${n}"` : ''}><th scope="row">${name}</th><td><button hx-delete="/m/${n}"${style}>Remove</button></td></tr>`)
  .join('');
const KIM = [1, 'Kim'];
const SAM = [2, 'Sam'];
const ALEX = [3, 'Alex'];
const JO = [4, 'Jo'];
const byRow = async (page, row) => (await controls(page)).find(c => c.row === row);

test('§5.5 the random part differs between documents, and a ref from another document is gone', async t => {
  const page = await open(t, '<button>a</button>', { exposed: true });
  const { ref } = await control(page, 'a');
  await page.reload();
  const { ref: next } = await control(page, 'a');
  assert.notEqual(ref.split('-')[1], next.split('-')[1]);
  assert.equal(ref.split('-')[0], next.split('-')[0]);
  const { error } = await resolve(page, { do: 'press', ref });
  assert.deepEqual([error.code, error.outcome], ['gone', 'not-done']);
});

for (const style of ['innerMorph', 'innerHTML']) {
  for (const ids of [false, true]) {
    test(`§5.5 removing Sam's row with ${style}, ${ids ? 'with' : 'without'} row ids`, async t => {
      const page = await open(t, `<table><tbody id="t">${table([KIM, SAM, ALEX, JO], { ids })}</tbody></table>`,
        { exposed: true, routes: { '/rows': table([KIM, ALEX, JO], { ids }) } });
      const sam = await byRow(page, 'Sam');
      const alex = await byRow(page, 'Alex');
      const kim = await byRow(page, 'Kim');
      await page.evaluate(() => { window.node = document.querySelectorAll('button')[1]; });
      await swap(page, '/rows', '#t', style);
      const handed = await page.evaluate(() => window.node.isConnected);
      assert.equal(handed, style === 'innerMorph' && !ids, 'whether the node that was Sam\'s is now Alex\'s');
      const { error } = await resolve(page, { do: 'press', ref: sam.ref });
      if (handed) {
        assert.equal(error.code, 'changed');
        assert.deepEqual([error.control.row, error.control.request], ['Alex', 'DELETE /m/3']);
        assert.notEqual(error.control.ref, sam.ref);
        assert.equal((await resolve(page, { do: 'press', ref: error.control.ref })).control.row, 'Alex');
      } else assert.equal(error.code, 'gone');
      // Without ids the morph shifts every later button up a row, so Alex's own ref fails too. It never presses Jo's.
      const own = await resolve(page, { do: 'press', ref: alex.ref });
      if (handed) assert.deepEqual([own.error.code, own.error.control.row], ['changed', 'Jo']);
      else assert.equal(own.control.row, 'Alex');
      assert.equal((await resolve(page, { do: 'press', ref: kim.ref })).control.row, 'Kim');
    });
  }
}

test('§5.5 refs that nothing on the page matches are forgotten', async t => {
  const page = await open(t, '<button>Keep</button><button id="b"></button>', { exposed: true });
  const { ref } = await control(page, 'Keep');
  const kept = await page.evaluate(() => {
    for (let n = 0; n < 10000; n++) {
      document.querySelector('#b').textContent = `Seen ${n}`;
      htmx.handrail.snapshot();
    }
    return htmx.handrail.internals.countRefs();
  });
  assert.ok(kept <= 5000, `${kept} refs are kept`);
  assert.equal((await control(page, 'Keep')).ref, ref);
});

const CHANGES = {
  label: button => { button.textContent = 'Delete'; },
  kind: button => { button.outerHTML = '<a href="/x">Remove</a>'; },
  'row name': button => { button.closest('tr').cells[0].textContent = 'Samuel'; },
  'row id': button => { button.closest('tr').id = 'other'; },
  'form-control name': button => { button.name = 'other'; },
  method: button => { button.removeAttribute('hx-delete'); button.setAttribute('hx-post', '/m/2?k=1'); },
  path: button => { button.setAttribute('hx-delete', '/m/9?k=1'); },
  'query string': button => { button.setAttribute('hx-delete', '/m/2?k=2'); },
  'hx-vals': button => { button.setAttribute('hx-vals', '{"a": 2}'); },
  'button value': button => { button.value = '3'; },
  'hidden inputs of its form': button => { button.form.elements.id.value = 'h3'; }
};
for (const [what, change] of Object.entries(CHANGES)) {
  test(`§5.5 the fingerprint includes the ${what}`, async t => {
    const page = await open(t, `<table><tr id="r"><th scope="row">Sam</th><td><form>
      <input type="hidden" name="id" value="h2"><button name="n" value="2" hx-delete="/m/2?k=1" hx-vals='{"a": 1}'>Remove</button></form></td></tr></table>`, { exposed: true });
    const { ref } = await control(page, 'Remove');
    await page.evaluate(`(${change})(document.querySelector('button'))`);
    const { error } = await resolve(page, { do: 'press', ref });
    assert.equal(error.code, what === 'kind' ? 'gone' : 'changed');
    const text = JSON.stringify(error).replace(/h[0-9]+-[a-z0-9]{4}/g, '(ref)'); // a ref's random part can end in "h3"
    assert.ok(!/k=|\\"a\\"|hx-vals|h[23]"/.test(text), `leaks the fingerprint: ${text}`);
  });
}

test('§5.5 a control that changes and changes back has its old ref again', async t => {
  const page = await open(t, '<button>Save</button>');
  const { ref } = await control(page, 'Save');
  const name = text => page.evaluate(to => { document.querySelector('button').textContent = to; }, text);
  await name('Saving');
  assert.notEqual((await controls(page))[0].ref, ref);
  await name('Save');
  assert.equal((await controls(page))[0].ref, ref);
});
