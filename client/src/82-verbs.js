// 82-verbs: what each verb refuses, and how it acts (§8). Every action goes through the element a person would use.

/** Why a resolved step can't be done now, as an { error }, or null (§10.5 step 3). For `set` it also plans the write. */
function whyUnfit(step) {
  const { do: verb, control, submitter, value } = step;
  const unusable = whyUnusable(control) ?? (submitter && whyUnusable(submitter));
  if (unusable) return unusable;
  if (verb === 'follow') return whyNoFollow(control, control.el);
  if (verb === 'press') return whyNoPress(control);
  if (verb !== 'set') return null;
  const moved = whyNotInTool(step); // a named call's field must still be in its tool's form
  if (moved) return moved;
  step.plan = planSet(control, value, step.call.tool !== null);
  return step.plan.error ? step.plan : null;
}

/** A press does what the control that it activates would do, so it is refused what that one is (§8.1). */
function whyNoPress(control) {
  const { acted } = control;
  const at = acted ?? control;
  if (at.els.some(isSecret) && (at.kind === 'toggle' || isRadio(at.el))) {
    return fail('needs-person', `${nameOf(control)} changes something secret. Ask the person to do it.`);
  }
  if (!acted) return null;
  if (isHidden(acted.el)) return fail('unsupported', `${nameOf(control)} can't be pressed. An agent can do nothing with it.`);
  if (isDisabled(acted.el)) return fail('disabled', `${nameOf(control)} is for something that is disabled.`);
  return isLink(acted.el) ? whyNoFollow(control, acted.el) : null;
}

/** A link or form, with this submit button, opens in another tab, window or frame. A formtarget="" means this one. */
function opensElsewhere(el, submitter = null) {
  const own = domOf(el).getAttribute('target') || document.querySelector('base[target]')?.getAttribute('target');
  return ((submitter?.getAttribute('formtarget') ?? own) || '_self').toLowerCase() !== '_self';
}

const ELSEWHERE = 'opens in another tab or window';

/** A new tab takes the agent out of this page, and so does anything that isn't a web address (§8.4). */
function whyNoFollow(control, el) {
  const refuse = why => fail('needs-person', `${nameOf(control)} ${why}. Ask the person to use it.`);
  if (opensElsewhere(el)) return refuse(ELSEWHERE);
  if (el.hasAttribute('download')) return refuse('downloads a file');
  if (!/^https?:$/.test(toUrl(el.getAttribute('href'))?.protocol ?? '')) return refuse('is not a web address');
  return null;
}

/** A form that the browser itself would submit is refused where a link to the same place would be (§8.4, §8.5). */
function whyNoSubmit(step, { direct, native }) {
  const isAway = direct && native !== null && submits(step) && opensElsewhere(stepForm(step), stepSubmitter(step));
  return isAway ? fail('needs-person', `${nameOf(step.control)} ${ELSEWHERE}. Ask the person to use it.`) : null;
}

/** Do it. Gives an { error } or null. Sets step.unchanged when there was nothing to do. */
function perform(step) {
  const { do: verb, control, submitter, plan } = step;
  const { el, kind } = control;
  switch (verb) {
    case 'press': case 'follow':
      el.click();
      return null;
    case 'submit':
      if (submitter) submitter.el.click();
      else HTMLFormElement.prototype.requestSubmit.call(el); // a field can be called requestSubmit
      return null;
    case 'set':
      if (plan.unchanged) return unchanged(step);
      return writeField(step, plan);
  }
  const wanted = verb === 'open';
  if (el.open === wanted) return unchanged(step);
  if (kind === 'details') {
    const summary = summaryOf(el);
    if (summary) summary.click();
    else el.open = wanted;
  } else if (typeof el.requestClose === 'function') el.requestClose(); // the page can cancel this, as it can Escape
  else el.close();
  return el.open === wanted ? null : fail('refused', `The page kept ${nameOf(control)} ${wanted ? 'closed' : 'open'}.`);
}

function unchanged(step) {
  step.unchanged = true;
  return null;
}
