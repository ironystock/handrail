// 77-guard: the clicks, native submits and followed links that a step causes, judged as they happen (§10.3 "Backstop").
// What was judged before the dispatch goes through once. Anything else goes only if no rule and no mark has a say in it.

/** form or link -> what is known of the way it is about to leave: { cause, act, event, data, isJudged, isOpen } */
const departures = new WeakMap();

/**
 * An act is { el, submitter, request }: the form or link, its submit button or null, and what the browser would request.
 * That is read each time, because a listener can change it until the browser has made it.
 */
const submitAct = (form, submitter) => ({ el: form, submitter, get request() { return nativeSubmit(form, submitter); } });
const linkAct = link => ({ el: link, submitter: null, get request() { return followRequest(link); } });

const isCovered = ({ el, submitter }) => markOf(el, submitter) !== null
  || (isLive(el) && Boolean(api.attributeValue(el, 'hx-confirm')));

/** What a step's approval or permission covers, for dispatch() to set just before it acts. */
function grantFor(step, { native, direct, ask: cover }) {
  const link = stepLink(step);
  const opens = link === step.control.el && step.opens;
  if (!direct || !native || (step.call.rules.allow === null && !cover && !opens)) return null;
  const el = link ?? stepForm(step);
  const submitter = link ? null : stepSubmitter(step);
  // A person, or a rule in their place, has seen the entries, so they are part of what was approved. Without the button
  // as well, because form.submit() leaves it out, but only where that changes nothing: the button has no name.
  const ways = submitter?.getAttribute('name') ? [submitter] : [submitter, null];
  const entries = cover && !link ? [...new Set(ways)].map(one => wirePrint(readForm(el, one))) : null;
  return { el, submitter, method: native.method, href: native.url.href, entries, opens, isAsked: cover !== null, isUsed: false };
}

const CHANGED = 'Something on the page changed it after it was approved, so the browser was stopped.';

/** Why this act may not go on, as [code, text], or null when it may. `data` is what it would send, as pairs. */
function whyStopped({ step, followUp }, act, data) {
  const { granted, call } = step;
  const { el, submitter, request } = act;
  const isGranted = granted && !granted.isUsed && granted.el === el && (submitter === granted.submitter || submitter === null);
  const isHolding = !followUp && (step.isHolding || step.links.some(link => link.guarded && !link.ended));
  const opens = isGranted && granted.opens && !isHolding && confirmMark(step.control, false) === null;
  if (isGranted && (granted.isAsked || opens || !isCovered(act))) { // a rule's permission doesn't answer a mark
    const isSame = request?.method === granted.method && request.url.href === granted.href && !opensElsewhere(el, submitter)
      && (!granted.entries || granted.entries.includes(wirePrint(data)));
    return isSame ? null : ['changed', CHANGED];
  }
  if (!isCovered(act) && !isHolding && (call.rules.allow === null || !request)) return null;
  return ['needs-person', 'It would have made the browser send something that nobody was asked about. Ask the person to do it.'];
}

/** Judge an act that nothing has prevented. `prevent` stops it. Anything that goes wrong here stops it too. */
function judge(known, data, prevent) {
  const { cause, act } = known;
  let why;
  try {
    why = whyStopped(cause, act, data());
  } catch (error) {
    report(error);
    why = ['refused', 'Something went wrong while it was being checked.'];
  }
  if (why) {
    prevent();
    stopped(cause, act, ...why);
  } else {
    known.isJudged = true;
    const { granted } = cause.step;
    if (granted?.el === act.el && !granted.isUsed) {
      granted.isUsed = true;
      known.granted = granted;
    }
  }
}

/** How long a step waits for the browser to leave by a submit that its listeners didn't see through to the end. */
const SUBMIT_WAIT = 50;

/** The step waits until this has been judged, so that its result can say what came of it. */
function waitFor(known) {
  const { coming } = known.cause.step;
  if (known.cause.followUp) return;
  coming.add(known);
  setTimeout(() => judged(known), SUBMIT_WAIT);
}

function judged(known) {
  if (known.cause?.step.coming.delete(known)) changed();
}

/** Something that a step caused was stopped. The step fails, or has a warning, or it is told as a late request (§4.6). */
function stopped({ step, followUp }, act, code, text) {
  if (!followUp) {
    for (const link of step.links) if (link.settle) deny(link, 'needs-person', 'The browser would have sent it as well.');
  }
  if (step.over) {
    const { request, el } = act ?? {};
    const about = request ? describeRequest(request.method, request.url, markedBy(el, 'secret') !== null) : null;
    announce(document, 'late', { request: about, ok: false, code, via: step.call.via });
  } else if (followUp) step.stoppedLater = code;
  else step.stopped ??= { code, text };
  changed();
}

/**
 * Run `look` after every other listener has had the event, also when one of them stops it on the way. Only a listener
 * that calls stopImmediatePropagation() before ours can keep it from running; guardNavigate sees what comes of that.
 */
function lookLast(event, look) {
  const done = new AbortController();
  const check = ({ currentTarget, eventPhase }) => {
    const isEnd = currentTarget === window && eventPhase !== Event.CAPTURING_PHASE;
    if (!isEnd && !event.cancelBubble && (event.bubbles || currentTarget !== event.target)) return;
    done.abort();
    look();
  };
  for (const at of event.composedPath()) {
    if (at !== window) domOf(at).addEventListener(event.type, check, { capture: true, signal: done.signal });
    domOf(at).addEventListener(event.type, check, { signal: done.signal });
  }
  setTimeout(() => done.abort());
}

/** Called for every event that the client hears, with its cause. Gives the cause, which rule 5 of §9.1 can still add. */
function guardEvent(event, cause) {
  if (!(event.target instanceof Element)) return cause;
  if (event.type === 'click') return guardClick(event, cause);
  if (event.type === 'submit') return guardSubmit(event, cause);
  if (event.type === 'formdata') noteEntries(event, cause);
  return cause;
}

function guardClick(event, cause) {
  const { target } = event;
  const at = activatedBy(target);
  const link = at && isLink(at) ? at : null;
  if (link) departures.delete(link);
  if (!cause && recentSteps.size === 0) return null;
  const page = makePage();
  const used = [...new Set([domOf(target).closest(candidateSelector()), at])].filter(Boolean).map(page.controlOf);
  cause ??= used.some(control => confirmMark(control)) ? lateCause(event) : null;
  if (!cause) return null;
  const isOwn = !cause.followUp && cause.step.clicks.delete(target);
  if (!isOwn && used.some(isUnasked)) {
    event.preventDefault();
    event.stopImmediatePropagation(); // its listeners are what the mark is about
    stopped(cause, link && linkAct(link), 'needs-person', 'It would have used another control that needs a person\'s approval. Ask the person to do it.');
    return cause;
  }
  if (link && followRequest(link)) {
    const known = { cause, act: linkAct(link), isJudged: false };
    departures.set(link, known);
    lookLast(event, () => {
      if (!event.defaultPrevented) judge(known, () => [], () => event.preventDefault());
    });
  }
  return cause;
}

/** A control that a mark covers, and whose click nothing further on will ask about: htmx doesn't hold what it does. */
function isUnasked(control) {
  if (!confirmMark(control)) return false;
  const { el, request } = control;
  const form = isSubmitButton(el) ? formOf(el) : null;
  return !(takesClick(el) && markOf(el)) && !(form && listensOn(requestSpecs(form), 'submit', form)) && !(isField(el) && request?.live);
}

function guardSubmit(event, cause) {
  const { target: form, submitter } = event;
  const act = submitAct(form, submitter);
  cause ??= isCovered(act) ? lateCause(event) : null;
  const known = { cause, act, event, data: null, isJudged: !cause, isOpen: true };
  departures.set(form, known);
  queueMicrotask(() => { known.isOpen = false; });
  if (!cause) return null;
  waitFor(known);
  lookLast(event, () => {
    if (!event.defaultPrevented) judge(known, () => readForm(form, submitter), () => event.preventDefault());
    judged(known);
  });
  return cause;
}
