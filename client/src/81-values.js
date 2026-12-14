// 81-values: writing a field, and taking the value back while a request that the write caused is held (§8.2).

/**
 * What a `set` did to its field:
 * - old, now: the state before, and after the page's own listeners had their say
 * - holds: its requests that wait for an answer; approvals: those that may go
 * - isOut: the old value is back in the field
 */
const makeChange = ({ target, state, wanted }) => ({
  target, state, wanted, old: state.read(), now: wanted, holds: new Set(), approvals: new Set(), isDenied: false,
  isOut: false, isWritten: false
});

/** Set the field as a person would, with the events that follow. Gives an { error } or null. */
function writeField(step, plan) {
  const { control } = step;
  const { target, state, wanted } = plan;
  const change = makeChange(plan);
  step.change = change;
  noteSet(step.call, control);
  let error = null;
  if (target.type === 'checkbox' || target.type === 'radio') {
    // A secret that is already right must look the same as one that isn't, and a click would turn a checkbox off.
    if (control.secret && sameState(state.read(), wanted)) sendFieldEvents(target);
    else target.click();
    if (!sameState(state.read(), wanted) && step.events.some(event => event.type === 'click' && event.defaultPrevented)) {
      error = fail('refused', `The page didn't let ${nameOf(control)} change.`);
    }
  } else {
    state.write(wanted);
    if (!sameState(state.read(), wanted)) {
      state.write(change.old);
      step.change = null;
      const type = target.type && target.type !== 'text' ? ` It is a ${target.type} field.` : '';
      return fail('rejected', `${nameOf(control)} didn't take that value.${type} Use the field's own format.`);
    }
    sendFieldEvents(target);
  }
  change.now = state.read();
  change.isWritten = true;
  settleField(change);
  return error;
}

function sendFieldEvents(el) {
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/** A request that this step's `set` caused is being held. */
function holdField(link) {
  const change = changeOf(link);
  if (!change) return;
  change.holds.add(link);
  settleField(change);
}

/** It has its answer. */
function releaseField(link, isApproved) {
  const change = changeOf(link);
  if (!change) return;
  change.holds.delete(link);
  if (isApproved) change.approvals.add(link);
  else {
    change.approvals.delete(link);
    change.isDenied = true;
  }
  settleField(change);
}

const changeOf = ({ step, followUp }) => followUp ? null : step.change;

/**
 * The old value stands while anything is held, and for good if nothing was approved. Otherwise a poll, or the
 * person's own request, would send what nobody approved. Never while the events are still being dispatched, and only
 * while the field holds what the client last put there, so a person's typing is left alone.
 */
function settleField(change) {
  if (!change.isWritten) return;
  const shouldBeOut = change.holds.size > 0 || (change.isDenied && change.approvals.size === 0);
  if (shouldBeOut === change.isOut) return;
  const [from, to] = shouldBeOut ? [change.now, change.old] : [change.old, change.now];
  if (!sameState(change.state.read(), from)) return;
  change.state.write(to);
  change.isOut = shouldBeOut;
}
