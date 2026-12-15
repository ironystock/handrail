// 66-causes: which step, if any, caused an event (§9.1 rules 1 to 4).

/** The step whose dispatch is on the stack, or null. Everything that happens meanwhile is its doing. */
let dispatching = null;

/** event -> { step, followUp } for the events a step caused. They last as long as the event does. */
const causes = new WeakMap();
/** Trusted events of these names that the browser dispatched with no script running: a person's own. */
const unprompted = new WeakSet();
const UNPROMPTED = ['submit', 'input', 'formdata', 'beforeinput', 'search', 'copy', 'cut', 'paste', 'compositionstart',
  'compositionupdate', 'compositionend'];
/** The field that a person has just changed, if its `change` follows in the same task: a choice, a file, a range, a date or a colour. */
let changedByPerson = null;
/** Every event that noteEvent has had. */
const noted = new WeakSet();
/** Events that may still be being dispatched: a person's own, and those a step caused. */
const deviceEvents = new Set();
const causedEvents = new Set();

// Every name that the client itself needs to hear. Trigger names are added as htmx meets them. Moves and hovers aren't here,
// because the browser also sends those by itself when the page changes under a pointer that is at rest.
const BASE_NAMES = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick',
  'contextmenu', 'wheel', 'keydown', 'keyup', 'keypress', 'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'dragstart', 'drag', 'dragenter', 'dragover', 'dragleave', 'drop', 'dragend', ...UNPROMPTED,
  'reset', 'change', 'invalid', 'beforetoggle', 'toggle', 'close', 'cancel'];
const heard = new Set();
/** Those that an element of htmx's is triggered by. */
const triggerNames = new Set();

/** Listen for an event name from now on. `window` in the capture phase comes before any listener on an element. */
function hear(name) {
  if (heard.has(name)) return;
  heard.add(name);
  // A microtask runs between two listeners only when no script is on the stack, so a script's click() or
  // requestSubmit() fails the test. It proves nothing for change, close and toggle (§9.1).
  window.addEventListener(name, event => {
    if (!event.isTrusted || !UNPROMPTED.includes(name)) return;
    queueMicrotask(() => {
      if (event.eventPhase === 0) return; // a script's, and over
      unprompted.add(event);
      if (name === 'input') noteTyped(event);
    });
  }, true);
  // Only 77-guard.js stops anything here, and a listener that might would slow down scrolling.
  window.addEventListener(name, noteEvent, { capture: true, passive: !['click', 'submit'].includes(name) });
}

const CHANGED_AT_ONCE = ['checkbox', 'radio', 'select-one', 'select-multiple', 'file', 'range', 'date', 'time',
  'datetime-local', 'month', 'week', 'color'];

/** A person has put something into a field themselves. */
function noteTyped({ target }) {
  forgetAgent(target);
  if (!CHANGED_AT_ONCE.includes(target.type)) return;
  changedByPerson = target;
  setTimeout(() => { changedByPerson = null; });
}

/** Listen for what the elements under root are triggered by. htmx never says which event it got. */
function hearTriggers(root) {
  const powered = [...domOf(root).querySelectorAll('[data-htmx-powered]')];
  if (root._htmx) powered.push(root);
  for (const el of powered) {
    for (const spec of el._htmx?.triggerSpecs ?? []) {
      const name = eventName(spec);
      triggerNames.add(name);
      if (waitOf(spec) > 0) slowNames.add(name);
      if (isSender(el)) sendNames.add(name);
      hear(name);
    }
  }
}

const isDeviceEvent = event => event.isTrusted && (event instanceof MouseEvent || event instanceof KeyboardEvent
  || (typeof TouchEvent === 'function' && event instanceof TouchEvent));

/** A person did this, as far as the event itself shows. */
const isPersonal = event => isDeviceEvent(event) || unprompted.has(event);

/** Those of a set of events that are still being dispatched. eventPhase is 0 once dispatch is over. */
function stillRunning(events) {
  for (const event of events) if (event.eventPhase === 0) events.delete(event);
  return events;
}

/** A person or the page itself started this, so the follow-up rules don't apply (§9.1). */
function isTheirs(event) {
  if (event instanceof Event) {
    if (isPersonal(event)) return true;
    if (event.isTrusted && event.type === 'change' && event.target === changedByPerson) return true;
  }
  return stillRunning(deviceEvents).size > 0;
}

/** An event that htmx sends itself: on a timer, or when something scrolls into view. */
const isSent = (event, name) => event instanceof Event && event.type === name && !event.isTrusted && !event.bubbles;

function noteEvent(event) {
  if (noted.has(event)) return;
  noted.add(event);
  const cause = guardEvent(event, causeOfEvent(event));
  if (cause) causes.set(event, cause);
  if (cause && !dispatching) stillRunning(causedEvents).add(event);
  noteWaiting(event, cause);
}

function causeOfEvent(event) {
  if (dispatching) {
    if (['click', 'submit', 'invalid'].includes(event.type)) dispatching.events.push(event);
    if (event.type === 'beforetoggle') dispatching.toggling.push(event);
    return { step: dispatching, followUp: false };
  }
  if (event.type === 'invalid') runningCall?.step?.events.push(event); // a trigger with a delay validates late
  if (isPersonal(event)) stillRunning(deviceEvents).add(event);
  return expectedCause(event) ?? runningCause(event) ?? windowCause(event);
}

/** The cause of a caused event that is still being dispatched, when this one starts inside it. */
function runningCause(event) {
  const running = [...stillRunning(causedEvents)].map(one => causes.get(one)).filter(Boolean);
  return running.find(({ followUp }) => !followUp) ?? (isTheirs(event) ? null : running.at(-1)) ?? null;
}

/** How long after a step something covered by a mark still counts as following from it (§9.1 rule 5). Provisional. */
const LATE_MS = 1000;
/** Steps that have been dispatched, until LATE_MS after they ended. */
const recentSteps = new Set();

/** Rule 5: the step that could be behind this, unless it is shown to be a person's. Only for what a mark covers. */
function lateCause(event) {
  if (isTheirs(event) || isSent(event, 'every')) return null;
  const recent = [...recentSteps];
  const step = recent.findLast(({ call }) => call.via === 'webmcp') ?? recent.at(-1);
  return step ? { step, followUp: true } : null;
}

/** Rule 4: an event in the follow-up window of a linked request, unless a person or the page caused it. */
function windowCause(event) {
  const link = openWindow();
  if (!link) return null;
  if (event.type === 'beforetoggle') link.toggling.push(event);
  if (event.type === 'toggle' || event.type === 'close') link.toggled.push(event);
  return isTheirs(event) || isSent(event, 'every') || isSent(event, 'intersect') ? null : { step: link.step, followUp: true };
}

/**
 * A linked request that has an answer and hasn't finished, or null. htmx sets ctx.response as soon as it has one, so
 * no other extension can hide this. If several could be the cause, one that came through WebMCP wins, because its
 * rules are the stricter ones; else the newest.
 */
function openWindow() {
  const open = [...inFlight].filter(({ ctx, ended, broken }) =>
    ctx.response !== undefined && !ended && !broken && !isStream(ctx));
  return open.findLast(({ step }) => step.call.via === 'webmcp') ?? open.at(-1) ?? null;
}

/** hx-sse and hx-multipart both read such an answer for as long as the server keeps it open. */
const isStream = ({ response }) =>
  /text\/event-stream|multipart\/(mixed|parallel)/.test((response?.raw?.headers?.get('Content-Type') ?? '').toLowerCase());

/** The step that caused this request, as { step, followUp }, or null. Called while htmx configures it. */
function causeOf({ sourceElement, sourceEvent, request, confirm }) {
  const waiting = takeWaiting(sourceElement, isSent(sourceEvent, 'every'));
  if (dispatching) return { step: dispatching, followUp: false };
  // For an event on window itself, htmx can have added its listener before the client did.
  if (sourceEvent instanceof Event && sourceEvent.eventPhase !== 0) noteEvent(sourceEvent);
  const known = causes.get(sourceEvent) ?? waiting ?? runningCause(sourceEvent);
  if (known) return known;
  if (isTheirs(sourceEvent) || isSent(sourceEvent, 'every')) return null;
  const isRestore = !(sourceEvent instanceof Event) && request.headers?.['HX-History-Restore-Request'] !== undefined;
  if (isRestore) return null;
  const link = isSent(sourceEvent, 'intersect') ? null : openWindow();
  if (link) return { step: link.step, followUp: true };
  return confirm || markOf(sourceElement, sourceEvent?.submitter) ? lateCause(sourceEvent) : null;
}

/** The names in an HX-Trigger header, so that a delayed listener's event is recorded too. */
function namesIn(header) {
  if (!header) return [];
  if (header[0] !== '{') return header.split(',').map(name => name.trim()).filter(Boolean);
  try {
    return Object.keys(api.HCON.parse(header));
  } catch {
    return []; // htmx will fail on it as well (§9.4)
  }
}

onStart(() => {
  for (const name of BASE_NAMES) hear(name);
  // An extension that comes after this one, such as hx-ws, sets up its triggers after the hook below. The event comes last.
  window.addEventListener(htmxEvent('htmx:after:process'), ({ target }) => {
    if (target instanceof Element) hearTriggers(target);
  }, true);
});

onHook('htmx_after_process', root => {
  if (root instanceof Element) hearTriggers(root);
});

onHook('htmx_before_response', (el, { ctx }) => {
  for (const name of namesIn(ctx.hx?.trigger)) hear(name);
});
