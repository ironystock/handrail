// 65-waits: events of a step that wait in an element's `delay` or `throttle`, or for hx-ws to send (§9.1).

/** How long after its time a waiting event still counts. Timers run late when the page is busy. */
const WAIT_SLACK = 40;

/**
 * element -> { cause, until } while an event that a step caused waits there. A newer event replaces it in htmx, and what
 * is then sent still has the step's values in it. So the element's next request is the step's, whoever's event it has.
 */
const waitingIn = new Map();
/** Names of the events that some element hears with a delay or throttle, or sends a message for. */
const slowNames = new Set();

const waitOf = ({ delay, throttle }) => window.htmx.parseInterval(delay ?? throttle) ?? 0;
const isSender = el => el._htmx?.ws?.sendInitialized === true;

/** Called for every event that the client hears, before htmx gets it. `cause` is null when no step caused it. */
function noteWaiting(event, cause) {
  if (!slowNames.has(event.type) || (!cause && waitingIn.size === 0)) return;
  const [start] = event.composedPath();
  for (const el of document.querySelectorAll('[data-htmx-powered]')) {
    const now = performance.now();
    const known = waitingIn.get(el);
    if (known && known.until < now) waitingIn.delete(el);
    if (!cause && !(known?.until >= now)) continue;
    const heard = (isSender(el) ? el._htmx.triggerSpecs : requestSpecs(el)).filter(spec =>
      (waitOf(spec) > 0 || isSender(el)) && hears(spec, el, event.type, start));
    if (heard.length === 0) continue;
    const wait = Math.max(...heard.map(waitOf)) + WAIT_SLACK;
    waitingIn.set(el, { cause: cause ?? known.cause, until: now + wait });
    setTimeout(changed, timerMs(wait + 1));
  }
}

/** The cause of what is waiting in el, or null. It is taken out, unless a timer of el's is only passing by. */
function takeWaiting(el, isTimer = false) {
  const known = waitingIn.get(el);
  if (!known) return null;
  if (!isTimer) waitingIn.delete(el);
  return known.until >= performance.now() ? known.cause : null;
}

/** A request of the step's own may still come from an element where its event waits. */
const isWaitingForDelayed = step => [...waitingIn.values()].some(({ cause, until }) =>
  cause.step === step && !cause.followUp && until >= performance.now());

onHook('htmx_before_cleanup', el => { waitingIn.delete(el); });
