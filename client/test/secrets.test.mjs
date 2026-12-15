import assert from 'node:assert/strict';
import { test } from 'node:test';
import { control, controls, open, query, resolve, snapshot, swap } from './helpers.mjs';
import { ready } from './acting.mjs';

const VALUE = 'hunter2';

/** Everything the read side can return about a page, as one string. */
async function everything(page, names = []) {
  const parts = [await snapshot(page), await query(page, {}), await query(page, { text: VALUE })];
  for (const label of [...names, VALUE]) {
    for (const verb of ['press', 'set', 'submit', 'expect', 'open', 'follow']) {
      parts.push(await resolve(page, { do: verb, label }));
    }
  }
  return JSON.stringify(parts).replaceAll(`matches \\"${VALUE}\\"`, '').replaceAll(`\\"${VALUE}\\" looks`, '');
}

test('§10.2 what makes a field secret, and what it shows', async t => {
  const tokens = ['current-password', 'new-password', 'one-time-code', 'cc-number', 'CC-CSC', 'section-a billing cc-exp'];
  const page = await open(t, `<input type="password" aria-label="pw" value="${VALUE}">
    <input type="PASSWORD" aria-label="pw empty">
    ${tokens.map(token => `<input aria-label="${token}" autocomplete="${token}" value="${VALUE}">`).join('')}
    <input aria-label="mark" hx-handrail:secret value="${VALUE}">
    <textarea aria-label="area" hx-handrail:secret>${VALUE}</textarea>
    <input type="checkbox" aria-label="box" hx-handrail:secret>
    <form id="f" hx-handrail:secret></form><input form="f" aria-label="owned" value="${VALUE}">
    <input aria-label="username" autocomplete="username" value="open">`, { exposed: true });
  const found = Object.fromEntries((await controls(page)).filter(c => c.kind !== 'form').map(c => [c.label, [c.value, c.secret]]));
  assert.deepEqual(found, { pw: ['[secret]', true], 'pw empty': ['', true],
    ...Object.fromEntries(tokens.map(token => [token, ['[secret]', true]])), mark: ['[secret]', true],
    area: ['[secret]', true], box: ['[secret]', true], null: ['[secret]', true], username: ['open', undefined] });
  assert.ok(!(await everything(page, ['pw', 'mark', 'area'])).includes(VALUE));
});

test('§5.6, §10.2 a secret field has no invalid and no problem: the browser and the page quote the value there', async t => {
  const page = await open(t, `<input id="a" type="password" aria-label="a" value="${VALUE}">
    <input type="password" aria-label="b" value="${VALUE}" pattern="[0-9]+" title="b">
    <input type="password" aria-label="c" value="${VALUE}" aria-invalid="true" aria-describedby="m"><p id="m">${VALUE} is too short</p>`);
  const message = await page.evaluate(value => {
    const field = document.querySelector('#a');
    field.setCustomValidity(`${value} is in a list of leaked passwords`);
    return field.validationMessage;
  }, VALUE);
  assert.ok(message.includes(VALUE), 'the browser does quote it');
  const found = (await snapshot(page)).controls;
  assert.deepEqual(found.map(c => [c.invalid, c.problem]), Array(3).fill([undefined, undefined]));
});

test('§10.2 the text of a secret region is left out of labels, rows, sections, messages and paths', async t => {
  const page = await open(t, `
    <section hx-handrail:secret aria-label="Codes"><h2>${VALUE}</h2><button>${VALUE}</button>
      <button aria-label="${VALUE}">x</button><a href="/codes/${VALUE}">${VALUE}</a><p role="status">${VALUE}</p>
      <table><tr><th scope="row">${VALUE}</th><td><input placeholder="${VALUE}" title="${VALUE}"></td></tr></table></section>
    <p role="alert">Code: <b hx-handrail:secret>${VALUE}</b></p>
    <p role="status">Type it: <input type="password" value="${VALUE}"><textarea>not a message</textarea></p>
    <input type="submit" value="${VALUE}" hx-handrail:secret>
    <button hx-get="/codes/${VALUE}" hx-handrail:secret aria-label="Copy code">${VALUE}</button>
    <p id="p" hx-handrail:secret>${VALUE}</p><button aria-labelledby="p">Show</button>
    <input aria-label="bad" required aria-describedby="p">`, { exposed: true });
  const result = await snapshot(page);
  const all = await everything(page, ['Copy code', 'Show', 'bad']);
  assert.ok(!all.includes(VALUE), all.slice(Math.max(0, all.indexOf(VALUE) - 600), all.indexOf(VALUE) + 100));
  assert.deepEqual(result.messages, ['Code:', 'Type it:']);
  assert.equal((await control(page, 'Copy code')).request, 'GET [secret]');
});

test('§10.2 a secret choice shows no options, and no search or near match confirms one', async t => {
  const page = await open(t, `<select aria-label="Card" autocomplete="cc-number"><option value="1">${VALUE}</option></select>
    <fieldset><legend>Pick</legend><label><input type="radio" name="r" value="${VALUE}" hx-handrail:secret checked>${VALUE}</label></fieldset>`,
  { exposed: true });
  const [card, pick] = await controls(page);
  for (const one of [card, pick]) {
    assert.deepEqual([one.value, one.secret, 'options' in one], ['[secret]', true, false]);
  }
  assert.equal((await query(page, { text: VALUE })).total, 0);
  assert.ok(!(await everything(page, ['Card', 'Pick'])).includes(VALUE));
});

test('§10.2 query can\'t be used to guess the value of a secret field', async t => {
  const page = await open(t, `<input type="password" aria-label="pw" value="${VALUE}">`);
  assert.equal((await query(page, { text: VALUE })).total, 0);
});

test('§10.2 a field stays secret after a "show password" script changes its type', async t => {
  const page = await open(t, `<input id="p" type="password" aria-label="pw" value="${VALUE}"><button id="b">Show</button>`, {
    scripts: { '/show.js': `addEventListener('click', e => { if (e.target.id === 'b') document.querySelector('#p').type = 'text'; });` }
  });
  await page.click('#b'); // no tool has been called yet
  assert.equal(await page.evaluate(() => document.querySelector('#p').type), 'text');
  const found = await control(page, 'pw');
  assert.deepEqual([found.type, found.value, found.secret], ['text', '[secret]', true]);
});

test('§10.2 even when a script added the field, changed it and asked at once', async t => {
  const page = await open(t, '<div id="t"></div>');
  const found = await page.evaluate(value => {
    document.querySelector('#t').innerHTML = `<input type="password" aria-label="pw" value="${value}">`;
    document.querySelector('#t input').type = 'text';
    return htmx.handrail.snapshot().controls[0];
  }, VALUE);
  assert.deepEqual([found.value, found.secret], ['[secret]', true]);
});

const field = type => `<input id="p" name="password" type="${type}" value="${VALUE}" aria-label="pw">`;
const SWAPS = {
  'outerHTML, form by id': [`<form id="login">${field('password')}</form>`, '#p', 'outerHTML'],
  'outerHTML, form by its htmx URL': [`<form hx-post="/login">${field('password')}</form>`, '#p', 'outerHTML'],
  'outerHTML, form by its action': [`<form action="/login">${field('password')}</form>`, '#p', 'outerHTML'],
  'outerHTML, no form': [field('password'), '#p', 'outerHTML'],
  'innerMorph': [`<form id="login">${field('password')}</form>`, '#login', 'innerMorph'],
  'outerMorph': [`<form id="login">${field('password')}</form>`, '#p', 'outerMorph']
};
for (const [name, [body, target, style]] of Object.entries(SWAPS)) {
  test(`§10.2 a "show password" swap keeps the field secret: ${name}`, async t => {
    const page = await open(t, `${body}<button id="show" hx-get="/shown" hx-target="${target}" hx-swap="${style}">Show</button>`,
      { exposed: true, routes: { '/shown': field('text') } });
    await page.evaluate(() => {
      window.swapped = new Promise(done => document.addEventListener('htmx:finally:request', done, { once: true }));
    });
    await page.click('#show');
    await page.evaluate(() => window.swapped);
    assert.deepEqual(await page.evaluate(() => [document.querySelector('#p').type, document.querySelector('#p').value]),
      ['text', VALUE], 'the page now shows it');
    const found = await control(page, 'pw');
    assert.deepEqual([found.value, found.secret], ['[secret]', true]);
    assert.ok(!(await everything(page, ['pw'])).includes(VALUE));
  });
}

test('§10.2 a password field that arrives in a swap is noted before anyone looks', async t => {
  const page = await open(t, '<div id="t"></div>', { routes: { '/form': `<form id="login">${field('password')}</form>`,
    '/shown': field('text') } });
  await swap(page, '/form', '#t', 'innerHTML');
  await swap(page, '/shown', '#p', 'outerHTML');
  assert.equal((await control(page, 'pw')).value, '[secret]');
});

test('§10.2 the same field name in another form is not secret', async t => {
  const page = await open(t, `<form id="a"><input type="password" name="code" aria-label="pw" value="${VALUE}"></form>
    <form id="b"><input name="code" aria-label="promo" value="SPRING"></form>`);
  assert.equal((await control(page, 'promo')).value, 'SPRING');
});

test('§10.2 a ref error doesn\'t give a secret away', async t => {
  const page = await open(t, `<form id="login">${field('password')}</form>`, { exposed: true });
  const { ref } = await control(page, 'pw');
  await page.evaluate(() => document.querySelector('#p').setAttribute('aria-label', 'renamed'));
  const { error } = await resolve(page, { do: 'set', ref });
  assert.deepEqual([error.code, error.control.value], ['changed', '[secret]']);
  assert.ok(!JSON.stringify(error).includes(VALUE));
});

test('§10.2 an agent may name a secret field, to set it', async t => {
  const page = await open(t, `<form id="login">${field('password')}</form>`, { exposed: true });
  assert.equal((await resolve(page, { do: 'set', label: 'pw' })).control.id, 'p');
});

test('§10.1, §10.2 what a form owner hides stays hidden outside the form, and so does a marked SVG title', async t => {
  const page = await open(t, `<form id="hf" hx-handrail:hidden></form><form id="sf" hx-handrail:secret></form><form id="pf"></form>
    <table><tr><td><button form="hf">${VALUE}</button></td><td><button>Act</button></td></tr></table><div role="status"><button form="hf">${VALUE}</button></div>
    <input form="sf" aria-label="${VALUE}" placeholder="${VALUE}" value="x"><button form="sf" hx-post="/codes/${VALUE}" hx-vals='{"k": "${VALUE}"}'>${VALUE}</button>
    <button><svg><title hx-handrail:secret>${VALUE}</title></svg></button><button><svg><title hx-handrail:hidden>${VALUE}</title></svg></button>
    <button id="hc" form="hf" hx-post="/x" hx-confirm="${VALUE}">x</button><button form="pf">Plain</button><button><svg><title>Shown</title></svg></button>`,
  { exposed: true, scripts: ready('document.addEventListener("htmx:confirm", e => e.preventDefault());') });
  await page.click('#hc'); // a person's own question, which an agent is told about
  const all = await everything(page, ['Act']);
  assert.ok(!all.includes(VALUE), all.slice(Math.max(0, all.indexOf(VALUE) - 300), all.indexOf(VALUE) + 50));
  assert.deepEqual((await controls(page)).filter(c => c.kind !== 'form').map(c => [c.label, c.request]), [['Act', undefined], [null, undefined],
    [null, 'POST [secret]'], [null, undefined], [null, undefined], ['Plain', 'GET /page'], ['Shown', undefined]]);
});
