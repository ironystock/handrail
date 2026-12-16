// 52-describe: control descriptions (§5.6), redaction (§10.2), and the page text a snapshot reports (§7.1).

const OPTIONS_MAX = 20;
const MESSAGES_MAX = 10;

/** ref, kind, label, row and section only, as results and errors name a control (§11.1). */
function describeShort(control) {
  const short = { ref: refFor(control), kind: control.kind, label: control.label };
  if (control.row?.name) short.row = cut(control.row.name, ROW_MAX);
  if (control.section) short.section = cut(control.section, LABEL_MAX);
  return short;
}

/** The full description. `optionText` adds the options that contain these words, however far down they are. */
function describe(control, { optionText = null } = {}) {
  const { el, kind } = control;
  const out = describeShort(control);
  const name = control.label === null && isFieldKind(control) && cut(clean(el.getAttribute('name')), LABEL_MAX);
  if (name) out.name = name;
  out.do = [...control.verbs];
  // It can't be submitted without its default button, which an agent may not use (§8.5).
  if (kind === 'form' && hasHiddenSubmitter(control)) out.do = [];
  if (control.acted && isHidden(control.acted.el)) out.do = [];
  if (kind === 'text') out.type = el.localName === 'textarea' ? 'textarea' : el.type;
  const value = valueOf(control);
  if (value !== undefined) out.value = value;
  if (kind === 'choice' && !control.secret) Object.assign(out, describeOptions(control, optionText));
  if (kind === 'details' || kind === 'dialog') out.open = el.open;
  Object.assign(out, flagsOf(control));
  const confirm = confirmOf(control);
  if (confirm) out.confirm = confirm;
  const request = requestText(control);
  if (request) out.request = request;
  return out;
}

const hasHiddenSubmitter = ({ el, page }) => {
  const button = page.defaultButton(el);
  return button !== null && isHidden(button);
};

/**
 * A secret toggle, radio group or select. Whatever tells its state tells the secret, and a select's options are the
 * secret's possible values (§10.2).
 */
const isSecretState = ({ kind, secret }) => secret && (kind === 'toggle' || kind === 'choice');

/** An option under a secret mark, in a choice that may not be secret itself. It stays secret, as a field does. */
const isSecretOption = option => isSecret(option);

/** A select that isn't secret, whose chosen option is. */
const hasSecretChoice = ({ kind, el }) => kind === 'choice' && !isRadio(el) && [...el.selectedOptions].some(isSecretOption);

/** A field's value as it may be shown, or undefined when there is none to show. */
function valueOf(control) {
  const { kind, secret } = control;
  if (!['text', 'file', 'toggle', 'choice'].includes(kind)) return undefined;
  // "Not ticked" and "nothing chosen" are values too, so these never show as empty.
  if (isSecretState(control) || hasSecretChoice(control)) return SECRET;
  const value = rawValue(control);
  if (!secret) return value;
  return value === undefined || value.length === 0 ? '' : SECRET;
}

/** The value itself, secret or not. Only valueOf, and the act side when it compares, may call this. */
function rawValue({ kind, el, els }) {
  switch (kind) {
    case 'text': return el.value;
    case 'file': return [...el.files].map(file => file.name).join(', ');
    case 'toggle': return el.checked;
  }
  if (isRadio(el)) return els.find(one => one.checked)?.value;
  const chosen = [...el.selectedOptions].filter(option => !markedBy(option, 'hidden'));
  return el.multiple ? chosen.map(option => option.value) : chosen[0]?.value;
}

/**
 * What can be chosen: { el, label, value, disabled }. Options that are marked hidden, or have the `hidden`
 * attribute or an ancestor with it, such as an optgroup, are left out. The act side must not offer these for a secret control.
 */
function optionsOf({ el, els }) {
  if (isRadio(el)) {
    return els.map(one => ({ el: one, label: elementLabel(one), value: one.value, disabled: isDisabled(one) }));
  }
  return [...el.options].filter(option => !option.closest('[hidden]') && !markedBy(option, 'hidden')).map(option => ({
    el: option, label: isUnreadable(option) ? '' : clean(option.label), value: option.value,
    disabled: option.matches(':disabled')
  }));
}

function describeOptions(control, optionText) {
  const options = optionsOf(control);
  const shown = options.filter(({ label }, i) =>
    i < OPTIONS_MAX || (optionText !== null && hasWords(label, optionText)));
  const out = {
    options: shown.map(({ el, label, value, disabled }) => {
      const option = isSecretOption(el) ? { label: null } : { label: cut(label, LABEL_MAX) || null, value };
      if (disabled) option.disabled = true;
      return option;
    })
  };
  if (options.length > OPTIONS_MAX) out.optionCount = options.length;
  return out;
}

const isTrue = (el, attribute) => domOf(el).getAttribute(attribute)?.toLowerCase() === 'true';

const isDisabled = el => domOf(el).matches(':disabled') || isTrue(el, 'aria-disabled');

function isInvalid(el) {
  return isTrue(el, 'aria-invalid') || (el.matches(FIELDS) && el.willValidate && !el.validity.valid);
}

function flagsOf(control) {
  const { el, els, kind, secret } = control;
  const isField = ['text', 'file', 'toggle', 'choice'].includes(kind);
  const flags = {};
  if (els.every(one => isDisabled(one) || isInert(one))) flags.disabled = true;
  if (isField) {
    if (els.some(one => one.required || isTrue(one, 'aria-required'))) flags.required = true;
    if ((kind === 'text' && el.readOnly) || isTrue(el, 'aria-readonly')) flags.readonly = true;
    const wrong = secret ? null : els.find(isInvalid); // it would tell something about the value
    if (wrong) {
      flags.invalid = true;
      const problem = problemOf(wrong);
      if (problem) flags.problem = problem;
    }
  }
  if (later.busy?.(control)) flags.busy = true;
  if (secret) flags.secret = true;
  return flags;
}

/** What is wrong with a field, as the page shows it or the browser words it. */
function problemOf(el) {
  const shown = attribute =>
    clean(idList(el, attribute).map(target => readText(target, { visible: true })).join(' '));
  return cut(shown('aria-errormessage') || shown('aria-describedby') || clean(el.validationMessage), PROBLEM_MAX);
}

/** The text of the visible live regions, in document order. Only the outermost of nested ones. */
function liveMessages() {
  const selector = '[role="status"],[role="alert"],[aria-live]:not([aria-live="off" i])';
  const messages = [];
  for (const region of document.querySelectorAll(selector)) {
    if (around(region, selector)) continue;
    const text = readText(region, { visible: true });
    if (text) messages.push(cut(text, MESSAGE_MAX));
    if (messages.length === MESSAGES_MAX) break;
  }
  return messages;
}

/** The page's address without the query string and fragment (§11.1). */
const pageUrl = () => location.href.split(/[?#]/)[0];
