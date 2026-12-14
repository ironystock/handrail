// 68-changes: events that are still to come from what a step changed (§9.1 "State changes"). Dialogs, details and popovers
// send `toggle` and `close` in a later task, when nothing on the stack shows what caused them. 67-moves.js has the rest.

const CHANGEABLE = 'dialog,details,[popover]';
/** How long a coming event is waited for. The browser sends it within a task or two; this is only a backstop. */
const CHANGE_WAIT = 1000;

/** The events that are still to come: { el, name, cause }. */
const expectedEvents = new Set();

function isOpen(el) {
  if (el.open === true) return true;
  try {
    return domOf(el).matches(':popover-open');
  } catch {
    return false;
  }
}

const openStates = () => new Map([...document.querySelectorAll(CHANGEABLE)].map(el => [el, isOpen(el)]));

/** Everything that noteChanges compares with. */
const pageState = () => ({ ...moveState(), open: openStates() });

/**
 * Compare with the states before, and expect the events that the changes will send. `toggling` holds the beforetoggle
 * events seen in between: a popover that opened and closed looks unchanged, and still sends a toggle. `toggled` holds
 * the events that have already come, which are no longer waited for.
 */
function noteChanges(before, { toggling, toggled = [] }, cause) {
  const expect = (el, name, waits = true) =>
    expectEvent(el, name, cause, waits && !toggled.some(({ type, target }) => type === name && target === el));
  for (const event of toggling) {
    if (event.defaultPrevented) continue; // the page cancelled the change, so nothing comes
    expect(event.target, 'toggle');
    if (event.newState === 'closed' && event.target.localName === 'dialog') expect(event.target, 'close');
  }
  if (!before) return;
  noteMoves(before, cause);
  // Also what has been removed meanwhile: it still sends its event.
  for (const el of new Set([...before.open.keys(), ...document.querySelectorAll(CHANGEABLE)])) {
    const open = isOpen(el);
    const isNew = !before.open.has(el);
    if (isNew ? !open : before.open.get(el) === open) continue;
    if (el.localName === 'details') expect(el, 'toggle', !isNew);
    if (el.localName === 'dialog' && !open) expect(el, 'close');
  }
}

function expectEvent(el, name, cause, waits, ms = CHANGE_WAIT) {
  if ([...expectedEvents].some(one => one.el === el && one.name === name)) return;
  const expected = { el, name, cause };
  expectedEvents.add(expected);
  if (waits) cause.step.coming.add(expected);
  const over = () => {
    clearTimeout(timer);
    domOf(el).removeEventListener(name, arrived, true);
    expectedEvents.delete(expected);
    if (cause.step.coming.delete(expected)) changed();
  };
  // The listener is on the element, because window misses the event once the element is removed.
  const arrived = event => {
    if (event.target !== el) return;
    causes.set(event, cause);
    causedEvents.add(event);
    setTimeout(over); // after the page's own listeners have run
  };
  const timer = setTimeout(over, timerMs(ms));
  domOf(el).addEventListener(name, arrived, true);
}

/** The cause of an event that a state change was going to send, or null. */
function expectedCause({ target, type }) {
  return [...expectedEvents].find(({ el, name }) => el === target && name === type)?.cause ?? null;
}

// The states before a linked request's answer changes the page. Without this hook, beforetoggle still shows most.
onHook('htmx_before_response', (el, { ctx }) => {
  const link = links.get(ctx);
  if (link) link.before = pageState();
});

onHook('htmx_finally_request', (el, { ctx }) => {
  const link = links.get(ctx);
  if (link && ctx.response) noteChanges(link.before, link, { step: link.step, followUp: true });
});
