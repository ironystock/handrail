// 84-expect: checks that change nothing (§8.7).

const SECRET_STATES = ['filled', 'empty', 'present', 'absent', 'enabled', 'disabled'];

/** Answer an `expect` step. Gives an { error } or null. */
function expectStep(step) {
  const { value } = step;
  const state = step.state ?? (value === undefined ? 'present' : null);
  const found = resolveStep(step.spec);
  if (state === 'absent') return whyPresent(found, step);
  if (found.error) return found;
  step.control = found.control;
  step.short = describeShort(found.control);
  const { control } = step;
  if (control.secret && (value !== undefined || !SECRET_STATES.includes(state))) {
    return fail('unsupported', `${nameOf(control)} is secret. Only these can be checked: ${SECRET_STATES.join(', ')}.`);
  }
  if ((isSecretState(control) || hasSecretChoice(control)) && ['filled', 'empty'].includes(state)) {
    return fail('unsupported', `Whether ${nameOf(control)} is ${state} is secret.`);
  }
  const held = value === undefined ? true : holdsValue(control, value);
  if (held.error) return held;
  const isSo = state === null ? true : inState(control, state);
  if (isSo.error) return isSo;
  if (held && isSo) return null;
  const wanted = held ? state : 'the value expected';
  return expectFailed(`${nameOf(control)} is not ${wanted}.`, { control: describe(control) });
}

const expectFailed = (message, extra) =>
  fail('expect-failed', `${message} Decide again from how the page is now.`, extra);

/** The only case where not finding a control is what was asked for. Anything else that went wrong stays an error. */
function whyPresent({ control, error }, { spec }) {
  if (control) return expectFailed(`${nameOf(control)} is on the page.`, { control: describe(control) });
  if (error.code === 'not-found' && !REF.test(spec.label?.trim() ?? '')) return null;
  if (error.code === 'gone') return null;
  if (error.code !== 'ambiguous') return { error };
  return expectFailed(`${error.count} controls match ${quote(spec.label)}.`, { candidates: error.candidates });
}

/** The control's value is this one: the value itself, or for a choice the option's label or value. */
function holdsValue(control, value) {
  const { el, kind } = control;
  if (!['text', 'toggle', 'choice', 'file'].includes(kind)) {
    return fail('unsupported', `${nameOf(control)} is a ${kind} and has no value to check.`, { control: describe(control) });
  }
  if (kind === 'toggle') return typeof value === 'boolean' ? el.checked === value : badValue(control, 'true or false');
  if (kind !== 'choice') return typeof value === 'string' ? rawValue(control) === value : badValue(control, 'a string');
  const words = [value].flat();
  if (words.some(one => typeof one !== 'string')) return badValue(control, 'an option, as a string');
  const chosen = optionsOf(control).filter(option => isRadio(el) ? option.el.checked : option.el.selected);
  if (chosen.some(option => isSecretOption(option.el))) return false;
  // Each text is put in its normal form once. A thousand values against a thousand options would freeze the page.
  const forms = chosen.map(({ label, value: own }) => [label === '' ? null : textForm(label), textForm(own)]);
  const wanted = words.map(textForm);
  const fits = (i, one) => (forms[i][0] !== null && sameForm(forms[i][0], one)) || sameForm(forms[i][1], one);
  return chosen.length === words.length && wanted.every(one => chosen.some((option, i) => fits(i, one)))
    && chosen.every((option, i) => wanted.some(one => fits(i, one)));
}

function inState(control, state) {
  const { el, els, kind } = control;
  const isOff = els.every(one => isDisabled(one) || isInert(one));
  switch (state) {
    case 'present': return true;
    case 'enabled': return !isOff;
    case 'disabled': return isOff;
    case 'open': case 'closed':
      if (kind === 'details' || kind === 'dialog') return el.open === (state === 'open');
      break;
    case 'filled': case 'empty':
      if (['text', 'toggle', 'choice', 'file'].includes(kind)) return isFilled(control) === (state === 'filled');
  }
  return fail('unsupported', `${nameOf(control)} is a ${kind}, which is never ${state}.`, { control: describe(control) });
}

function isFilled(control) {
  const value = rawValue(control);
  return typeof value === 'boolean' ? value : (value ?? '').length > 0;
}
