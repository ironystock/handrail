// 40-confirm: the mark that covers using a control, and the sentence to ask (§5.6 `confirm`, §10.3 "What has a confirm").
// This reads the markup. 72-covers.js decides what it means for a step and for the real request.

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

/** The form whose mark covers what el does: for the form itself and what is in it, but not its fields. */
function coveringForm(el) {
  if (isField(el)) return null;
  const form = formOf(el) ?? domOf(el).closest('form');
  return form && hasMark(form, 'confirm') ? form : null;
}

/**
 * The element whose confirm mark covers using the control, nearest first, or null: the control, its submitter or what
 * pressing it activates; then its form; then any other container. `target` is the radio button that is chosen.
 *
 * With `sends`, what is asked about is a request, whoever makes it. Without one, setting, opening and closing are
 * covered only by a mark on the control itself, and a form's mark only covers what submits it. A link counts as sending
 * also when it has no address of its own to fetch, if it does more than open a page (onlyOpens() in 72-covers.js).
 */
function confirmMark(control, sends = control.request !== null || (isLink(control.el) && !onlyOpens(control)), target = null) {
  const { el, els, kind, page } = control;
  const seen = at => at && !isHidden(at) ? at : null;
  const submitter = seen(kind === 'form' ? page.defaultButton(el) : null);
  const acted = seen(control.acted?.el);
  const own = [target, ...els, submitter, acted].find(one => one && hasMark(one, 'confirm'));
  if (own) return own;

  const button = isSubmitButton(acted ?? el) ? acted ?? el : null;
  const form = (sends || button || kind === 'form') && !(acted && isField(acted))
    ? coveringForm(el) ?? (acted && coveringForm(acted)) : null;
  if (form) return form;

  if (!sends && !isPressable(control) && kind !== 'link' && kind !== 'form') return null;
  const submitted = button && !takesClick(button) ? formOf(button) : null;
  return [submitter, target, el, acted, submitted].map(one => one && nearestMarkedContainer(one)).find(Boolean) ?? null;
}

/**
 * What the mark and the hx-confirm ask together, as { sentence, shown }, or null: the mark's words, then those of
 * hx-confirm if they differ. `plain` stands in for an empty mark, for code, and for a mark that `isMute`. `shown` is for
 * the agent, who may not read what a hidden or secret region says (§10.1, §10.2).
 */
function saying(mark, asked, plain, owner, isMute = false) {
  let sentence = mark ? (!isMute && clean(markValue(mark, 'confirm'))) || plain : '';
  if (asked) {
    const words = isScript(asked) ? '' : clean(asked);
    if (!words) sentence ||= plain;
    else if (words !== sentence) sentence = sentence ? `${sentence} ${words}` : words;
  }
  if (!sentence) return null;
  const isPrivate = (mark && isUnreadable(mark)) || (asked && isUnreadable(owner));
  return { sentence, shown: isPrivate ? plain : sentence };
}
