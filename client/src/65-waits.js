// 65-waits: events that an element has heard and not yet acted on: in a `delay` or `throttle`, in `js:` values that htmx
// is still working out, or on their way to hx-ws (§9.1).

/** How long after its time a waiting event still counts. Timers run late when the page is busy. */
const WAIT_SLACK = 40;
/** How long a request whose js: values htmx is still working out is waited for. A backstop: it may never come. Provisional. */
const SCRIPT_WAIT = 5000;

/**
 * element -> what it has heard and not yet acted on, oldest first: [{ cause, due, event, traces }].
 * - An owner of requests is in it while an event of a step's waits there. A newer event replaces it in htmx, and what is
 *   then sent still has the step's values in it. So the element's next request is the step's, whoever's event it has.
 * - A sender (hx-ws) is in it for everybody's events, a person's with a null cause, because a message doesn't say which
 *   event it is for. Each event gives at most one message, oldest first.
 * - traces: what htmx's triggers looked like before it had the event, or null once it is known to have taken it.
 */
const waitingIn = new Map();
/** Names of the events that some element hears with a delay or throttle, and those that a sender hears. */
const slowNames = new Set();
const sendNames = new Set();

const waitOf = ({ delay, throttle }) => window.htmx.parseInterval(delay ?? throttle) ?? 0;

/** htmx works out the values or headers of el's requests with code, after the event (htmx.js:1880-1889). */
const isLater = el => ['hx-vals', 'hx-headers'].some(name => isScript(api.attributeValue(el, name)));

/** el's triggers that may act after the event has gone. A sender's all do, because a message waits its turn. */
function slowSpecs(el) {
  if (isSender(el)) return el._htmx.triggerSpecs;
  const specs = requestSpecs(el);
  return isLater(el) ? specs : specs.filter(spec => waitOf(spec) > 0);
}

/**
 * Once htmx takes an event, it sets throttledEvent of each of the element's triggers to null (htmx.js:804-807). A filter,
 * a `from:` or `target:` that doesn't match, or an event that never gets there, leaves it as it was. Undefined is the
 * same to htmx, and tells the two apart.
 */
function traceOf(spec) {
  if (spec.throttledEvent === null) spec.throttledEvent = undefined;
  return [spec, spec.throttledEvent];
}

/** Called for every event that the client hears, before htmx gets it. `cause` is null when no step caused it. */
function noteWaiting(event, cause) {
  const { type } = event;
  if (!sendNames.has(type) && !(cause ? triggerNames.has(type) : slowNames.has(type) && waitingIn.size > 0)) return;
  const [start] = event.composedPath();
  // Unless the client hears it first, htmx may have had it already: then it counts as taken. So does a timer's. An event
  // on window itself, such as hashchange, reaches htmx's listener there before the client's capture listener.
  const isFirst = event.currentTarget === window && event.eventPhase === Event.CAPTURING_PHASE && !isSent(event, 'every');
  for (const el of document.querySelectorAll('[data-htmx-powered]')) {
    if (!(el._htmx?.triggerSpecs ?? []).some(spec => hears(spec, el, type, start))) continue;
    const sends = isSender(el);
    const waits = waitsOf(el);
    if (!sends && !cause && waits.length === 0) continue;
    const heard = slowSpecs(el).filter(spec => hears(spec, el, type, start));
    if (heard.length === 0) continue;
    const wait = Math.max(...heard.map(waitOf));
    // What a page script does a little after a step, and not for a person, may be the step's (§9.1 rule 5).
    const own = sends ? cause ?? (markOf(el) ? lateCause(event) : null) : cause ?? waits.at(-1).cause;
    const isTraced = isFirst && !heard.some(spec => spec.capture);
    const one = { cause: own, due: performance.now() + wait, event, traces: isTraced ? heard.map(traceOf) : null };
    waitingIn.set(el, [...waits, one]);
    setTimeout(() => { // htmx has had it by now
      waitsOf(el);
      changed();
    });
    setTimeout(() => expire(el, one), timerMs(wait + WAIT_SLACK + 1));
  }
}

/** What still waits in el, without the events that htmx didn't take. */
function waitsOf(el) {
  const waits = (waitingIn.get(el) ?? []).filter(one => {
    if (one.traces?.some(([spec, trace]) => spec.throttledEvent !== trace)) one.traces = null;
    return !one.traces || one.event.eventPhase !== 0;
  });
  if (waits.length) waitingIn.set(el, waits);
  else waitingIn.delete(el);
  return waits;
}

/** Its time is past. A message may still wait behind others, and htmx may still be working out js: values. */
function expire(el, one) {
  const forget = () => {
    waitingIn.set(el, waitsOf(el).filter(other => other !== one));
    waitsOf(el);
    changed();
  };
  const step = one.cause?.step;
  if (isSender(el)) connectionOf(el)?.sending?.then(forget, forget) ?? forget();
  else if (isLater(el) && !step?.events.some(({ type }) => type === 'invalid')) setTimeout(forget, SCRIPT_WAIT);
  else forget();
}

/** hx-ws's connection for a sender: messages are sent one after the other, in its `sending` chain. */
function connectionOf(el) {
  for (let at = el; at; at = at.parentElement) if (at._htmx?.ws?.connection) return at._htmx.ws.connection;
  return null;
}

/** The cause of what waits in el for a request, or null. It is taken out, unless a timer of el's is only passing by. */
function takeWaiting(el, isTimer = false) {
  const waits = waitsOf(el);
  if (!isTimer) waitingIn.delete(el);
  return waits.at(-1)?.cause ?? null;
}

/** The cause of a message that el is about to send: that of its oldest event whose time has come, or undefined if none. */
function takeMessage(el) {
  const waits = waitsOf(el);
  const at = waits.findIndex(({ due }) => due <= performance.now() + 1);
  if (at === -1) return undefined;
  const [one] = waits.splice(at, 1);
  waitsOf(el);
  changed();
  return one.cause;
}

/** A request or message of the step's own may still come from an element where its event waits. */
const isWaitingForDelayed = step => [...waitingIn.keys()].some(el =>
  waitsOf(el).some(({ cause }) => cause?.step === step && !cause.followUp));

onHook('htmx_before_cleanup', el => { waitingIn.delete(el); });

// htmx failed on el's js: values, so no request will come.
onHook('htmx_error', (el, detail) => {
  if (detail.ctx || isSender(el) || !waitingIn.delete(el)) return;
  changed();
});
