// 66-causes: which step, if any, caused an event (§9.1 rules 1 to 4).

/** The step whose dispatch is on the stack, or null. Everything that happens meanwhile is its doing. */
let dispatching = null;

/** event -> { step, followUp } for the events a step caused. They last as long as the event does. */
const causes = new WeakMap();
/** Trusted `submit` and `input` events that the browser dispatched with no script running: a person's own. */
const unprompted = new WeakSet();
/** Events that may still be being dispatched: a person's device events, and those a step caused. */
const deviceEvents = new Set();
const causedEvents = new Set();

// Every name that the client itself needs to hear. Trigger names are added as htmx meets them.
const BASE_NAMES = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu',
  'keydown', 'keyup', 'keypress', 'touchstart', 'touchend', 'submit', 'reset', 'input', 'change', 'invalid',
  'beforetoggle', 'toggle', 'close', 'cancel'];
const heard = new Set();

/** Listen for an event name from now on. `window` in the capture phase comes before any listener on an element. */
function hear(name) {
  if (heard.has(name)) return;
  heard.add(name);
  // A microtask runs between two listeners only when no script is on the stack, so a script's click() or
  // requestSubmit() fails the test. It proves nothing for change, close and toggle (§9.1).
  window.addEventListener(name, event => {
    if (event.isTrusted && (name === 'submit' || name === 'input')) queueMicrotask(() => unprompted.add(event));
  }, true);
  window.addEventListener(name, noteEvent, true);
}

/** Listen for what the elements under root are triggered by. htmx never says which event it got. */
function hearTriggers(root) {
  const powered = [...root.querySelectorAll('[data-htmx-powered]')];
  if (root._htmx) powered.push(root);
  for (const el of powered) for (const spec of el._htmx?.triggerSpecs ?? []) hear(eventName(spec));
}

const isDeviceEvent = event => event.isTrusted && (event instanceof MouseEvent || event instanceof KeyboardEvent
  || (typeof TouchEvent === 'function' && event instanceof TouchEvent));

/** Those of a set of events that are still being dispatched. eventPhase is 0 once dispatch is over. */
function stillRunning(events) {
  for (const event of events) if (event.eventPhase === 0) events.delete(event);
  return events;
}

/** A person or the page itself started this, so the follow-up rules don't apply (§9.1). */
function isTheirs(event) {
  if (event instanceof Event) {
    if (isDeviceEvent(event) || unprompted.has(event)) return true;
    if (['every', 'intersect'].includes(event.type) && !event.isTrusted && !event.bubbles) return true; // htmx's timers
  }
  return stillRunning(deviceEvents).size > 0;
}

function noteEvent(event) {
  if (dispatching) {
    causes.set(event, { step: dispatching, followUp: false });
    if (['click', 'submit', 'invalid'].includes(event.type)) dispatching.events.push(event);
    if (event.type === 'beforetoggle') dispatching.toggling.push(event);
    return;
  }
  if (event.type === 'invalid') runningCall?.step?.events.push(event); // a trigger with a delay validates late
  if (isDeviceEvent(event)) stillRunning(deviceEvents).add(event);
  const cause = expectedCause(event) ?? windowCause(event);
  if (!cause) return;
  causes.set(event, cause);
  stillRunning(causedEvents).add(event);
}

/** Rule 4: an event in the follow-up window of a linked request, unless a person or the page caused it. */
function windowCause(event) {
  const link = openWindow();
  if (!link) return null;
  if (event.type === 'beforetoggle') link.toggling.push(event);
  if (event.type === 'toggle' || event.type === 'close') link.toggled.push(event);
  return isTheirs(event) ? null : { step: link.step, followUp: true };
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

const isStream = ({ response }) =>
  (response?.raw?.headers?.get('Content-Type') ?? '').toLowerCase().includes('text/event-stream');

/** The step that caused this request, as { step, followUp }, or null. Called while htmx configures it. */
function causeOf({ sourceEvent, request }) {
  if (dispatching) return { step: dispatching, followUp: false };
  const known = causes.get(sourceEvent);
  if (known) return known;
  const running = [...stillRunning(causedEvents)].map(event => causes.get(event));
  const primary = running.find(({ followUp }) => !followUp);
  if (primary) return primary;
  if (isTheirs(sourceEvent)) return null;
  const isRestore = !(sourceEvent instanceof Event) && request.headers?.['HX-History-Restore-Request'] !== undefined;
  if (isRestore) return null;
  if (running.length) return running.at(-1);
  const link = openWindow();
  return link ? { step: link.step, followUp: true } : null;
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
});

onHook('htmx_after_process', root => {
  if (root instanceof Element) hearTriggers(root);
});

onHook('htmx_before_response', (el, { ctx }) => {
  for (const name of namesIn(ctx.hx?.trigger)) hear(name);
});
