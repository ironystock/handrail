import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, controls, labels, open, resolve, snapshot, swap } from './helpers.mjs';

const table = (people, { ids = false, style = '' } = {}) => people.map(([n, name]) =>
  `<tr${ids ? ` id="m${n}"` : ''}><th scope="row">${name}</th><td><button hx-delete="/m/${n}"${style}>Remove</button></td></tr>`)
  .join('');
const KIM = [1, 'Kim'];
const SAM = [2, 'Sam'];
const ALEX = [3, 'Alex'];
const JO = [4, 'Jo'];
const byRow = async (page, row) => (await controls(page)).find(c => c.row === row);

test('§5.5 the form of a ref; refs stay the same while nothing changes; numbers are not reused', async t => {
  const page = await open(t, '<button>a</button><button>b</button>');
  const first = (await controls(page)).map(c => c.ref);
  first.forEach(ref => assert.match(ref, /^h[0-9]+-[a-z0-9]{4}$/));
  assert.deepEqual((await controls(page)).map(c => c.ref), first);
  await page.evaluate(() => { document.querySelector('button').textContent = 'c'; });
  const [changed, same] = (await controls(page)).map(c => c.ref);
  assert.equal(same, first[1]);
  assert.ok(!first.includes(changed));
});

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

test('§5.5 a ref moves to the control that replaced it in an outerHTML swap', async t => {
  const form = '<form id="f" aria-label="Settings" hx-post="/save"><label>Name <input name="n"></label><button>Save</button></form>';
  const page = await open(t, form, { exposed: true, routes: { '/form': form } });
  const before = await controls(page);
  await page.evaluate(() => { window.old = document.querySelector('input'); });
  await swap(page, '/form', '#f', 'outerHTML');
  assert.equal(await page.evaluate(() => window.old.isConnected), false);
  const { ref } = before.find(c => c.label === 'Name');
  assert.equal((await resolve(page, { do: 'set', ref })).control.ref, ref);
  assert.deepEqual((await controls(page)).map(c => c.ref), before.map(c => c.ref), 'a snapshot keeps them too');
});

test('§5.5 a ref to one of two twins never moves to the other', async t => {
  const page = await open(t, '<div id="a"><button>Go</button></div><div><button>Go</button></div>', { exposed: true });
  const [{ ref }, other] = await controls(page);
  await page.evaluate(() => document.querySelector('#a').remove());
  assert.equal((await resolve(page, { do: 'press', ref })).error.code, 'gone');
  assert.equal((await controls(page))[0].ref, other.ref);
});

test('§5.5 nor does it move to a twin that arrived after the ref was issued', async t => {
  const page = await open(t, '<div id="a"><button>Go</button></div>', { exposed: true });
  const { ref } = await control(page, 'Go');
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button>Go</button>'));
  await snapshot(page);
  await page.evaluate(() => document.querySelector('#a').remove());
  assert.equal((await resolve(page, { do: 'press', ref })).error.code, 'gone');
});

test('§5.5 nor to one that was seen while the ref\'s own was still in the document', async t => {
  const page = await open(t, '<button id="a">Go</button>', { exposed: true });
  const { ref } = await control(page, 'Go');
  await page.evaluate(() => {
    document.querySelector('#a').hidden = true;
    document.body.insertAdjacentHTML('beforeend', '<button>Go</button>');
  });
  await snapshot(page);
  await page.evaluate(() => document.querySelector('#a').remove());
  assert.equal((await resolve(page, { do: 'press', ref })).error.code, 'gone');
});

test('§5.5 no ref is forgotten while its control is on the page, however many there are', async t => {
  const rows = people => people.map(n => `<tr><th scope="row">P${n}</th>${['a', 'b', 'c'].map(to =>
    `<td><button hx-post="/${to}/${n}">${to}</button></td>`).join('')}</tr>`).join('');
  const people = Array.from({ length: 2000 }, (_, n) => n);
  const page = await open(t, `<table><tbody id="t">${rows(people)}</tbody></table>`,
    { exposed: true, config: '{"handrail": {"limit": 10000}}', routes: { '/rows': rows([9999, ...people]) } });
  const before = (await controls(page)).map(c => c.ref);
  await swap(page, '/rows', '#t', 'innerHTML');
  assert.equal((await resolve(page, { do: 'press', ref: before[0] })).control?.row, 'P0');
  assert.deepEqual((await controls(page)).slice(3).map(c => c.ref), before);
});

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

test('§5.5 a value typed in, other row text, and a hidden input outside a row or in another one do not change a ref', async t => {
  const page = await open(t, `<form><input type="hidden" name="csrf" value="1"><label>Note <input name="note"></label></form>
    <form id="bulk"></form><table><tr><th scope="row">Al</th><td><input type="hidden" name="other" value="1" form="bulk"></td></tr><tr><th scope="row">Jo</th><td id="seen">1 minute ago</td><td><button form="bulk">Ping</button></td></tr></table>`);
  const before = (await controls(page)).map(c => c.ref);
  await page.evaluate(() => {
    document.querySelector('[name=csrf]').value = '2';
    document.querySelector('[name=other]').value = '2';
    document.querySelector('[name=note]').value = 'typed';
    document.querySelector('#seen').textContent = '2 minutes ago';
  });
  assert.deepEqual((await controls(page)).map(c => c.ref), before);
});

test('§5.5 a control that changes and changes back has its old ref again', async t => {
  const page = await open(t, '<button>Save</button>');
  const { ref } = await control(page, 'Save');
  const name = text => page.evaluate(to => { document.querySelector('button').textContent = to; }, text);
  await name('Saving');
  assert.notEqual((await controls(page))[0].ref, ref);
  await name('Save');
  assert.equal((await controls(page))[0].ref, ref);
});

test('§5.5 a control that is no longer shown is gone, and changed is never said of a hidden one', async t => {
  const page = await open(t, '<button>One</button>', { exposed: true });
  const { ref } = await control(page, 'One');
  await page.evaluate(() => {
    document.querySelector('button').textContent = 'Classified';
    document.querySelector('button').setAttribute('hx-handrail:hidden', '');
  });
  const { error } = await resolve(page, { do: 'press', ref });
  assert.equal(error.code, 'gone');
  assert.ok(!JSON.stringify(error).includes('Classified'));
});

test('§5.5 a radio group keeps its ref when its first button is replaced', async t => {
  const page = await open(t, `<fieldset id="f"><legend>Plan</legend><input type="radio" name="p" value="1" aria-label="A">
    <input type="radio" name="p" value="2" aria-label="B"></fieldset>`, { exposed: true });
  const { ref } = await control(page, 'Plan');
  await page.evaluate(() => {
    const old = document.querySelector('input');
    old.replaceWith(old.cloneNode());
  });
  assert.equal((await resolve(page, { do: 'set', ref })).control.ref, ref);
});

test('§5.5 text in the form of a ref is never matched against a label', async t => {
  const page = await open(t, '<button>h1-abcd</button>', { exposed: true });
  assert.equal((await resolve(page, { do: 'press', label: 'h1-abcd' })).error.code, 'not-found');
  assert.equal(await page.evaluate(() => htmx.handrail.query({ text: 'h1-abcd' }).total), 0);
  assert.deepEqual(await labels(page), ['h1-abcd']);
});
