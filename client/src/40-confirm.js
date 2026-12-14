// 40-confirm: the sentence a person would be asked (§5.6 `confirm`, §10.3 "What has a confirm").
// This reads the markup. It decides nothing: the act side must still look at the real request.

const VERB_WORDS = {
  press: 'Press', follow: 'Follow', submit: 'Submit', set: 'Set', open: 'Open', close: 'Close'
};

/** The client's own sentence, for an empty mark or an hx-confirm that is code. */
function plainSentence(control, verb = control.verbs[0]) {
  const name = control.label === null ? 'this control' : quote(control.label);
  const row = control.row?.name ? ` for ${quote(cut(control.row.name, ROW_MAX))}` : '';
  return `${VERB_WORDS[verb] ?? 'Use'} ${name}${row}?`;
}

const isPressable = ({ kind }) => kind === 'button' || kind === 'action' || kind.startsWith('role-');

function nearestMarkedContainer(el) {
  let at = markedBy(domOf(el).parentElement, 'confirm');
  while (at instanceof HTMLFormElement) at = markedBy(domOf(at).parentElement, 'confirm');
  return at;
}

/**
 * The element whose confirm mark covers using the control, nearest first, or null:
 * the control, its submitter or what pressing it activates; then its form, for submitting and for requests its buttons
 * own; then any other container, for every request inside it and for native actions other than set, open and close.
 */
function confirmMark(control) {
  const { el, els, kind, page, request } = control;
  const submitter = kind === 'form' ? page.defaultButton(el) : null;
  const acted = control.acted?.el ?? null;
  const own = [...els, submitter, acted].find(one => one && hasMark(one, 'confirm') && !isHidden(one));
  if (own) return own;

  let form = kind === 'form' ? el : null;
  if (isPressable(control) && (request || isSubmitButton(acted ?? el))) {
    form = formOf(acted ?? el) ?? domOf(acted ?? el).closest('form');
    if (acted && isField(acted)) form = null; // its form doesn't cover a field's own request
  }
  if (form && hasMark(form, 'confirm')) return form;

  const isNativeAction = isPressable(control) || kind === 'link' || kind === 'form';
  if (!isNativeAction && !request) return null;
  return nearestMarkedContainer(el) ?? (acted && nearestMarkedContainer(acted)) ?? (request?.owner === form && form ? nearestMarkedContainer(form) : null);
}

/** The whole sentence, or null when nothing asks. Words from a secret region are for the person only (§10.2). */
function confirmOf(control, verb) {
  const { request } = control;
  const mark = confirmMark(control);
  const asked = request?.live ? api.attributeValue(request.owner, 'hx-confirm') : null;
  const plain = plainSentence(control, verb);
  const sentence = joinSentence(mark, asked, plain);
  return sentence && ((mark && isUnreadable(mark)) || (asked && isUnreadable(request.owner))) ? plain : sentence;
}

/** The mark's words, then those of hx-confirm if they differ. `plain` stands in for an empty mark and for code. */
function joinSentence(mark, asked, plain) {
  let sentence = mark ? clean(markValue(mark, 'confirm')) || plain : '';
  if (asked) {
    const words = isScript(asked) ? '' : clean(asked);
    if (!words) sentence ||= plain;
    else if (words !== sentence) sentence = sentence ? `${sentence} ${words}` : words;
  }
  return sentence || null;
}
