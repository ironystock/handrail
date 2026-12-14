// 62-queues: which of htmx's request queues are occupied (§9.2), and what is waiting for the page to change.

/** Functions that look again each time something an act may be waiting for has changed. */
const watchers = new Set();

function changed() {
  for (const look of [...watchers]) look();
}

const report = error => console.error('handrail:', error);

const isPromise = value => typeof value?.then === 'function';

/** setTimeout fires at once when given more than it can count. */
const timerMs = ms => Math.min(ms, 2 ** 31 - 1);

/** The element whose queue htmx uses for owner, found the way htmx finds it (htmx.js:695-705). */
function queueElement(owner) {
  const sync = api.attributeValue(owner, 'hx-sync');
  if (!sync) return owner;
  let selector = sync;
  if (sync.includes(':')) selector = sync.slice(0, sync.lastIndexOf(':')).trim();
  else if (/^(drop|abort|replace|queue)/.test(sync)) selector = '';
  if (!selector) return owner;
  if (selector === 'this') {
    let written = null;
    api.attributeValue(owner, 'hx-sync', undefined, (value, el) => { written ??= el; });
    return written ?? owner;
  }
  return window.htmx.find(owner, selector) ?? owner;
}

/** htmx's queue object for owner, or null when it has never made a request. */
const queueOf = owner => queueElement(owner)._htmx_state?.rq ?? null;

/** queue -> the contexts that hold it. htmx keeps its own record private. */
const occupants = new WeakMap();
const queueHeldBy = new WeakMap();

const isOccupied = queue => queue !== null && (occupants.get(queue)?.size ?? 0) > 0;

function occupy(ctx) {
  if (queueHeldBy.has(ctx)) return;
  const queue = queueOf(ctx.sourceElement);
  if (!queue) return;
  queueHeldBy.set(ctx, queue);
  if (!occupants.has(queue)) occupants.set(queue, new Set());
  occupants.get(queue).add(ctx);
}

function vacate(ctx) {
  occupants.get(queueHeldBy.get(ctx))?.delete(ctx);
  endDropped();
  changed();
}

onHook('htmx_confirm', (el, { ctx }) => {
  occupy(ctx);
  // A newer request with `replace` takes the queue from one that the page is still asking about. That one may never
  // end, so it stops counting here.
  ctx.request.signal?.addEventListener('abort', () => {
    if (!begun.has(ctx)) vacate(ctx);
  }, { once: true });
});

/** Contexts that got as far as htmx:before:request. */
const begun = new WeakSet();

onHook('htmx_before_request', (el, { ctx }) => {
  begun.add(ctx);
  occupy(ctx);
});

// htmx frees the slot, and starts the next request in it, just after this event (htmx.js:631-637).
onHook('htmx_finally_request', (el, { ctx }) => queueMicrotask(() => vacate(ctx)));

later.busy = ({ request }) => Boolean(request?.live) && isOccupied(queueOf(request.owner));
