// 64-owners: what a step is likely to set off, read from the page before anything is dispatched (§9.2, §10.3).
// This is a prediction. It decides when to ask early and what to wait for, never that no approval is needed.

// These reach a listener on an ancestor only in the capture phase.
const QUIET_EVENTS = ['toggle', 'close', 'cancel'];

const summaryOf = details => details.querySelector(':scope > summary');

/** What a step operates: the control, or what pressing it activates (30-activates.js). */
const stepTarget = ({ control }) => control.acted?.el ?? control.el;

/** The form a step is about: the form itself, or the one that owns the control. */
const stepForm = step => step.control.kind === 'form' ? step.control.el : formOf(stepTarget(step));

/** The submit button a step clicks, or null. */
function stepSubmitter(step) {
  if (step.do === 'submit') return step.submitter?.el ?? null;
  const at = stepTarget(step);
  return step.do === 'press' && isSubmitButton(at) && formOf(at) ? at : null;
}

/** The link a step follows, named or around what is pressed, or null. */
const stepLink = step => ['press', 'follow'].includes(step.do) && isLink(stepTarget(step)) ? stepTarget(step) : null;

const submits = step => step.do === 'submit' || stepSubmitter(step) !== null;

/** The events that a step's verb gives, as [name, the element it starts at]. */
function eventsOf(step) {
  const { do: verb, control } = step;
  const { el, kind } = control;
  const fieldEvents = at => [...(['checkbox', 'radio'].includes(at.type) ? [['click', at]] : []), ['input', at], ['change', at]];
  if (verb === 'set') return fieldEvents(step.plan?.target ?? el);
  if (kind === 'details') return [['click', summaryOf(el) ?? el], ['toggle', el]];
  if (kind === 'dialog') return QUIET_EVENTS.map(name => [name, el]);
  const clicked = verb === 'submit' ? step.submitter?.el : el;
  const events = clicked ? [['click', clicked]] : [];
  const at = stepTarget(step);
  if (at.localName === 'details') events.push(['toggle', at]);
  else if (isField(at)) events.push(...fieldEvents(at));
  else if (clicked && at !== el && !at.contains(el)) events.push(['click', at]); // a label's button
  // When htmx takes the click of a submit button, the browser doesn't submit.
  const button = stepSubmitter(step);
  if (submits(step) && !(button && takesClick(button))) events.push(['submit', stepForm(step)]);
  else if (at.type === 'reset' && formOf(at)) events.push(['reset', formOf(at)]);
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
  try { // start can be window, which has neither
    if (spec.from === 'outside' && domOf(owner).contains(start)) return false;
    if (spec.target && !domOf(start).matches(spec.target)) return false;
  } catch {
    return false;
  }
  return (spec.listeners ?? []).some(({ fromElt, capture }) => fromElt === start
    || ((capture || !QUIET_EVENTS.includes(name)) && (fromElt === window || (start instanceof Node && Boolean(domOf(fromElt).contains?.(start))))));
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

/** Elements that will send a WebSocket message because of a step. Nothing holds one, so it is a direct action (§10.3). */
function likelySenders(step) {
  const events = eventsOf(step);
  return [...document.querySelectorAll('[data-htmx-powered]')].filter(el => el._htmx?.ws?.sendInitialized === true
    && el._htmx.triggerSpecs.some(spec => events.some(([name, start]) => hears(spec, el, name, start))));
}

/** The control itself, what is clicked for it, or its form. */
const isOwnOwner = (step, owner) => step.control.els.includes(owner) || owner === step.submitter?.el
  || owner === stepTarget(step) || owner === stepForm(step) || (step.control.kind === 'details' && owner === summaryOf(step.control.el));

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
  const link = stepLink(step);
  if (link) return followRequest(link);
  return submits(step) ? nativeSubmit(stepForm(step), stepSubmitter(step)) : null;
}

/**
 * What a step is about to do:
 * - owners: its likely owners
 * - direct: something happens that can't be held: a native action, or an owner's js: code (§10.3)
 * - script: the owner of that js: code, or null
 * - senders: elements that will send a WebSocket message
 * - native: the request the browser itself would make, unless htmx stops it
 */
function foresee(step) {
  const owners = likelyOwners(step);
  const own = owners.filter(({ owner }) => isOwnOwner(step, owner));
  const submitter = stepSubmitter(step);
  const script = own.find(({ owner }) => isScriptOwner(owner, submitter))?.owner ?? null;
  const clicked = stepLink(step) ?? submitter;
  const form = submits(step) ? stepForm(step) : null;
  const senders = likelySenders(step);
  // Both ways: htmx takes the event, and the browser may act on it too.
  const stopped = own.some(({ specs }) => (clicked && (listensOn(specs, 'click', clicked)
    || (clicked.contains(step.control.el) && listensOn(specs, 'click', step.control.el))))
    || (form && listensOn(specs, 'submit', form)));
  // hx-ws always stops a submit that it takes.
  const native = form && senders.includes(form) ? null : nativeRequest(step);
  return {
    owners, script, senders,
    // Once htmx runs an owner's code it has stopped the browser, so the browser's own request isn't what happens.
    native: script && stopped ? null : native,
    direct: own.length === 0 || script !== null || senders.length > 0 || (native !== null && !stopped)
  };
}
