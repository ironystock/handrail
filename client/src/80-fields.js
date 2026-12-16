// 80-fields: what `set` will write, and what it refuses (§8.2).

/** The browser's own `value` property. A page can put another one on the element. */
const nativeValue = el => Object.getOwnPropertyDescriptor(
  (el.localName === 'textarea' ? HTMLTextAreaElement : HTMLInputElement).prototype, 'value');

/** Every radio button of el's group, also those an agent can't see: one of them may be the choice. */
const radiosOf = el => [...document.querySelectorAll('input[type="radio" i]')].filter(one => one === el
  || (el.name !== '' && one.name === el.name && formOf(one) === formOf(el)));

/** How to read and write the true state of a control, without events. */
function stateOf({ el, kind }) {
  if (kind === 'text') {
    const { get, set } = nativeValue(el);
    return { read: () => get.call(el), write: value => set.call(el, value) };
  }
  if (kind === 'toggle') return { read: () => el.checked, write: checked => { el.checked = checked; } };
  if (isRadio(el)) {
    return {
      read: () => radiosOf(el).find(one => one.checked) ?? null,
      write: chosen => { for (const one of radiosOf(el)) one.checked = one === chosen; }
    };
  }
  if (!el.multiple) {
    return {
      read: () => el.selectedOptions[0] ?? null,
      write: option => { el.selectedIndex = option?.isConnected ? option.index : -1; }
    };
  }
  return {
    read: () => [...el.selectedOptions],
    write: options => { for (const option of el.options) option.selected = options.includes(option); }
  };
}

const sameState = (a, b) => Array.isArray(a) ? a.length === b.length && a.every((one, i) => one === b[i]) : a === b;

/** A person couldn't change it (§8.2). */
const isReadOnly = (el, kind) => (kind === 'text' && el.readOnly) || isTrue(el, 'aria-readonly');

/**
 * Work out what `set` will do: { error }, or { target, wanted, state, unchanged }. Writes nothing. It refuses what a
 * person couldn't do, because a script isn't stopped by the browser (§8.2). `byValue` matches a choice by option values
 * only, exactly, as a named tool must (§14.2). Only the client's own code sets it, never a step.
 */
function planSet(control, value, byValue = false) {
  const { el, kind, secret } = control;
  const name = nameOf(control);
  if (kind === 'file') return fail('needs-person', `A person must choose the file for ${name}. Ask them.`);
  if (isReadOnly(el, kind)) {
    return fail('disabled', `${name} is read-only. Look for what makes it editable.`);
  }
  // Setting one that is right already would look different from setting one that isn't, and a select would tell its options.
  if (isSecretState(control)) return fail('needs-person', `${name} is secret, so only a person can set it. Ask them.`);
  const state = stateOf(control);
  const found = kind === 'text' ? planText(control, value) : kind === 'toggle' ? planToggle(control, value)
    : planChoice(control, value, byValue);
  if (found.error) return found;
  // For a secret, "unchanged" would confirm a guess.
  return { target: el, state, ...found, unchanged: !secret && sameState(state.read(), found.wanted) };
}

const badValue = (control, accepted) => fail('bad-call', `${nameOf(control)} takes ${accepted}.`);

function planText(control, value) {
  const { el } = control;
  if (typeof value !== 'string') return badValue(control, 'a string');
  const wanted = el.localName === 'textarea' ? value.replace(/\r\n?/g, '\n') : value;
  if (el.maxLength >= 0 && wanted.length > el.maxLength) {
    return fail('invalid', `That is too long for ${nameOf(control)}. It takes at most ${el.maxLength} characters.`);
  }
  const range = outOfRange(el, wanted);
  return range ? fail('invalid', `That is outside what ${nameOf(control)} takes: ${range}.`) : { wanted };
}

/** What a number or date would have to be, or null when it is. A range input would silently move it. */
function outOfRange(el, value) {
  if (el.localName !== 'input' || value === '') return null;
  const probe = document.createElement('input');
  probe.type = el.type === 'range' ? 'number' : el.type;
  for (const name of ['min', 'max']) {
    const limit = el.getAttribute(name) ?? (el.type === 'range' ? { min: '0', max: '100' }[name] : null);
    if (limit !== null) probe.setAttribute(name, limit);
  }
  probe.value = value;
  const { rangeUnderflow, rangeOverflow } = probe.validity;
  return rangeUnderflow ? `at least ${probe.min}` : rangeOverflow ? `at most ${probe.max}` : null;
}

const planToggle = (control, value) =>
  typeof value === 'boolean' ? { wanted: value } : badValue(control, 'true or false');

function planChoice(control, value, byValue) {
  const { el } = control;
  const isMany = !isRadio(el) && el.multiple;
  if (typeof value !== 'string' && !(isMany && Array.isArray(value))) {
    return badValue(control, isMany ? 'a list of options' : 'one option, as a string');
  }
  const options = optionsOf(control).filter(option => !isSecretOption(option.el)); // a secret choice never gets here
  const forms = options.map(({ label, value: own }) => [textForm(label), textForm(own)]);
  const chosen = [];
  for (const given of [value].flat()) {
    const words = textForm(given);
    const byLabel = byValue ? [] : options.filter(({ label }, i) => label !== '' && sameForm(forms[i][0], words));
    // A disabled option matches a value only when no enabled one does. Labels are judged as they were.
    const byOwn = options.filter((option, i) => byValue ? option.value === given : sameForm(forms[i][1], words));
    const enabled = byOwn.filter(option => !option.disabled);
    const found = byLabel.length ? byLabel : enabled.length ? enabled : byOwn;
    if (found.length !== 1) {
      const count = found.length ? `${found.length} options of` : 'No option of';
      return fail('invalid', `${count} ${nameOf(control)} ${found.length ? 'match' : 'matches'} that value.`, describeOptions(control, null));
    }
    if (found[0].disabled) return fail('disabled', `That option of ${nameOf(control)} is disabled.`);
    chosen.push(found[0].el);
  }
  if (isRadio(el)) return { target: chosen[0], wanted: chosen[0] };
  return { wanted: isMany ? [...el.options].filter(option => chosen.includes(option)) : chosen[0] };
}
