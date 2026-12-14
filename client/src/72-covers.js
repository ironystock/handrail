// 72-covers: whether a request or a direct action has a confirm, and what it says (§10.3 "What has a confirm").

/** The form whose mark covers a request of owner's: for the form itself and what is in it, but not for its fields. */
function coveringForm(owner) {
  if (isField(owner) || owner.localName === 'a') return null;
  const form = owner.localName === 'form' ? owner : formOf(owner) ?? owner.closest('form');
  return form && hasMark(form, 'confirm') ? form : null;
}

/** The mark that covers a request of owner's, whatever it follows from. The nearest one wins. */
const markOf = (owner, submitter = null) => [submitter, owner].find(el => el && hasMark(el, 'confirm'))
  ?? coveringForm(owner) ?? nearestMarkedContainer(owner) ?? (submitter && nearestMarkedContainer(submitter));

/**
 * The confirm of one htmx request, as { sentence, shown }, or null. `asked` is what htmx itself would ask. The nearest
 * mark wins: the control's or submitter's, then the owner's or form's, then a container's. A mark on the control that
 * the step names covers every primary request of the step, whoever owns it.
 */
function coverOf(step, { owner, submitter = null, asked, primary }) {
  const named = primary ? [...step.control.els, step.control.acted?.el, step.submitter?.el] : [];
  const mark = named.find(el => el && hasMark(el, 'confirm')) ?? markOf(owner, submitter);
  return saying(mark, asked, primary ? step.plain : `Send a request that follows from this? ${step.plain}`, owner);
}

/** `shown` is for the agent, who may not read what a hidden or secret region says (§10.1). */
function saying(mark, asked, plain, owner) {
  const sentence = joinSentence(mark, asked, plain);
  if (!sentence) return null;
  const isPrivate = (mark && isUnreadable(mark)) || (asked && isUnreadable(owner));
  return { sentence, shown: isPrivate ? plain : sentence };
}

/**
 * The confirm of a step's direct action, or null. For a native action this is the mark that 40-confirm.js finds. An
 * owner's js: code has the same confirm as a request of that owner would.
 */
function directCover(step, { script }) {
  const { control } = step;
  if (script) {
    const cover = predictedCover(step, script);
    return cover && { sentence: `${cover.sentence} ${RUNS_CODE}`, shown: `${cover.shown} ${RUNS_CODE}` };
  }
  const { request } = control;
  const asked = request?.live ? api.attributeValue(request.owner, 'hx-confirm') : null;
  return saying(confirmMark(control), asked, step.plain, request?.owner ?? control.el);
}

const RUNS_CODE = 'This runs code on the page.';

/** The confirm that a request of this likely owner will have, as the markup stands. */
const predictedCover = (step, owner) => coverOf(step, {
  owner, submitter: stepSubmitter(step), asked: api.attributeValue(owner, 'hx-confirm'), primary: true
});

/** The client's own words for a step, for a mark that has none (§10.3). Read now, because the page will change. */
function plainWords({ do: verb, control, value }) {
  if (verb !== 'set' || control.secret || value === undefined) return plainSentence(control, verb);
  const to = Array.isArray(value) ? value.map(quote).join(', ') : typeof value === 'string' ? quote(value)
    : value ? 'on' : 'off';
  return `${plainSentence(control, verb).slice(0, -1)} to ${to}?`;
}

/**
 * Where an element stands: connected, and in which row. A morph can hand a held request's button or target to another
 * row, and the answer then lands there (§10.3 step 3).
 */
function placeOf(el) {
  if (!(el instanceof Element) || !el.isConnected) return null;
  const row = el.closest(ROW);
  if (!row) return 'no row';
  const { id, name } = readRow(row);
  return JSON.stringify([id, name]);
}
