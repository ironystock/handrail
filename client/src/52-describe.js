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
  out.do = [...control.verbs];
  // Its default button can't be named, so submitting fails as not-found (§8.5).
  if (kind === 'form' && hasHiddenSubmitter(control)) out.do = [];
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

/** A field's value as it may be shown, or undefined when there is none to show. */
function valueOf(control) {
  const { kind, secret } = control;
  if (!['text', 'file', 'toggle', 'choice'].includes(kind)) return undefined;
  const value = rawValue(control);
  if (!secret) return value;
  // "Not ticked" is a value too, so a secret toggle never shows as empty.
  if (kind === 'toggle') return SECRET;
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
 * attribute, are left out. The act side must not offer these for a secret control.
 */
function optionsOf({ el, els }) {
  if (isRadio(el)) {
    return els.map(one => ({ el: one, label: elementLabel(one), value: one.value, disabled: isDisabled(one) }));
  }
  return [...el.options].filter(option => !option.hidden && !markedBy(option, 'hidden')).map(option => ({
    el: option, label: isUnreadable(option) ? '' : clean(option.label), value: option.value,
    disabled: option.matches(':disabled')
  }));
}

function describeOptions(control, optionText) {
  const options = optionsOf(control);
  const shown = options.filter(({ label }, i) =>
    i < OPTIONS_MAX || (optionText !== null && hasWords(label, optionText)));
  const out = {
    options: shown.map(({ label, value, disabled }) => {
      const option = { label: cut(label, LABEL_MAX) || null, value };
      if (disabled) option.disabled = true;
      return option;
    })
  };
  if (options.length > OPTIONS_MAX) out.optionCount = options.length;
  return out;
}

const isTrue = (el, attribute) => el.getAttribute(attribute)?.toLowerCase() === 'true';

const isDisabled = el => el.matches(':disabled') || isTrue(el, 'aria-disabled');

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
    const wrong = els.find(isInvalid);
    if (wrong) {
      flags.invalid = true;
      const problem = problemOf(wrong, secret);
      if (problem) flags.problem = problem;
    }
  }
  if (later.busy?.(control)) flags.busy = true;
  if (secret) flags.secret = true;
  return flags;
}

/** What is wrong with a field, as the page shows it or the browser words it. A message can quote a secret. */
function problemOf(el, secret) {
  if (secret) return 'Not accepted.';
  const shown = attribute =>
    clean(idList(el, attribute).map(target => readText(target, { visible: true })).join(' '));
  return cut(shown('aria-errormessage') || shown('aria-describedby') || clean(el.validationMessage), PROBLEM_MAX);
}

/** The text of the visible live regions, in document order. Only the outermost of nested ones. */
function liveMessages() {
  const selector = '[role="status"],[role="alert"],[aria-live]:not([aria-live="off" i])';
  const messages = [];
  for (const region of document.querySelectorAll(selector)) {
    if (region.parentElement?.closest(selector)) continue;
    const text = readText(region, { visible: true });
    if (text) messages.push(cut(text, MESSAGE_MAX));
    if (messages.length === MESSAGES_MAX) break;
  }
  return messages;
}

/** The page's address without the query string and fragment (§11.1). */
const pageUrl = () => location.href.split(/[?#]/)[0];
