// 64-owners: what a step is likely to set off, read from the page before anything is dispatched (§9.2, §10.3).
// This is a prediction. It decides when to ask early and what to wait for, never that no approval is needed.

// These reach a listener on an ancestor only in the capture phase.
const QUIET_EVENTS = ['toggle', 'close', 'cancel'];

const summaryOf = details => details.querySelector(':scope > summary');

/** The form a step is about: the form itself, or the one that owns the control. */
const stepForm = ({ control }) => control.kind === 'form' ? control.el : formOf(control.el);

/** The submit button a step clicks, or null. */
const stepSubmitter = ({ do: verb, control, submitter }) => verb === 'submit' ? submitter?.el ?? null
  : verb === 'press' && isSubmitButton(control.el) && formOf(control.el) ? control.el : null;

const submits = step => step.do === 'submit' || stepSubmitter(step) !== null;

/** The events that a step's verb gives, as [name, the element it starts at]. */
function eventsOf(step) {
  const { do: verb, control } = step;
  const { el, kind } = control;
  if (verb === 'set') {
    const at = step.plan?.target ?? el;
    return [...(['checkbox', 'radio'].includes(at.type) ? [['click', at]] : []), ['input', at], ['change', at]];
  }
  if (kind === 'details') return [['click', summaryOf(el) ?? el], ['toggle', el]];
  if (kind === 'dialog') return QUIET_EVENTS.map(name => [name, el]);
  const clicked = verb === 'submit' ? step.submitter?.el : el;
  const events = clicked ? [['click', clicked]] : [];
  // When htmx takes the click of a submit button, the browser doesn't submit.
  if (submits(step) && !(clicked && takesClick(clicked))) events.push(['submit', stepForm(step)]);
  else if (el.type === 'reset' && formOf(el)) events.push(['reset', formOf(el)]);
  return events;
}

/** The trigger specs that make owner's own request. htmx keeps those of hx-on in the same list. */
function requestSpecs(owner) {
  if (!isLive(owner)) return [];
  const specs = owner._htmx.triggerSpecs ?? [];
  try {
    const written = api.attributeValue(owner, 'hx-trigger', undefined, undefined, false);
    const names = written ? api.parseTriggerSpecs(written).map(({ name }) => name)
      : [owner.matches('form') ? 'submit'
        : owner.matches('input:not([type=button]):not([type=submit]),select,textarea') ? 'change' : 'click'];
    const own = specs.filter(({ name }) => names.includes(name));
    return own.length ? own : specs; // the attribute has changed since htmx read it
  } catch {
    return specs;
  }
}

const eventName = ({ name }) => name.replace(/\[[^]*$/, '');

/** An event called `name` that starts at `start` reaches this trigger of owner's. */
function hears(spec, owner, name, start) {
  if (eventName(spec) !== name) return false;
  if (spec.from === 'self' && start !== owner) return false;
  if (spec.from === 'outside' && owner.contains(start)) return false;
  try {
    if (spec.target && !start.matches(spec.target)) return false;
  } catch {
    return false;
  }
  return (spec.listeners ?? []).some(({ fromElt, capture }) => fromElt === start
    || ((capture || !QUIET_EVENTS.includes(name)) && (fromElt === window || Boolean(fromElt.contains?.(start)))));
}

/** The likely owners of requests that a step makes: [{ owner, specs }]. */
function likelyOwners(step) {
  const events = eventsOf(step);
  const found = [];
  for (const owner of document.querySelectorAll('[data-htmx-powered]')) {
    const specs = requestSpecs(owner).filter(spec => events.some(([name, start]) => hears(spec, owner, name, start)));
    if (specs.length) found.push({ owner, specs });
  }
  return found;
}

/** The control itself, what is clicked for it, or its form. */
const isOwnOwner = (step, owner) => step.control.els.includes(owner) || owner === step.submitter?.el
  || owner === stepForm(step) || (step.control.kind === 'details' && owner === summaryOf(step.control.el));

// `once` may be spent, and a passive listener can't stop the browser (§10.3).
const isFirm = ({ once, passive }) => !once && !passive;

const listensOn = (specs, name, el) => specs.some(spec =>
  isFirm(spec) && eventName(spec) === name && (spec.listeners ?? []).some(({ fromElt }) => fromElt === el));

/** htmx stops the native action of this link or submit button whenever it is clicked. */
const takesClick = el => listensOn(requestSpecs(el), 'click', el);

/** The action that owner's request would have is code, which htmx runs and doesn't send. */
const isScriptOwner = (owner, submitter) => isScript(api.determineMethodAndAction(owner, { submitter }).action);

/** The request the browser itself would make for a step: { method, url } or null. */
function nativeRequest(step) {
  if (step.do === 'follow') return followRequest(step.control.el);
  return submits(step) ? nativeSubmit(stepForm(step), stepSubmitter(step)) : null;
}

/**
 * What a step is about to do:
 * - owners: its likely owners
 * - direct: something happens that can't be held: a native action, or an owner's js: code (§10.3)
 * - script: the owner of that js: code, or null
 * - native: the request the browser itself would make, unless htmx stops it
 */
function foresee(step) {
  const owners = likelyOwners(step);
  const own = owners.filter(({ owner }) => isOwnOwner(step, owner));
  const submitter = stepSubmitter(step);
  const script = own.find(({ owner }) => isScriptOwner(owner, submitter))?.owner ?? null;
  const clicked = step.do === 'follow' ? step.control.el : submitter;
  const form = submits(step) ? stepForm(step) : null;
  // Both ways: htmx takes the event, and the browser may act on it too.
  const stopped = own.some(({ specs }) =>
    (clicked && listensOn(specs, 'click', clicked)) || (form && listensOn(specs, 'submit', form)));
  const native = nativeRequest(step);
  return {
    owners, script, native,
    direct: own.length === 0 || script !== null || (native !== null && !stopped)
  };
}
