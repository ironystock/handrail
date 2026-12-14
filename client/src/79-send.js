// 79-send: the last looks at a request before it leaves (§10.3 steps 5 and 6, §8.2), and the native way around it.

onHook('htmx_before_request', (el, detail) => {
  const { ctx } = detail;
  const link = links.get(ctx);
  if (!link) return isStalePoll(ctx) ? false : undefined;
  try {
    return maySend(link, detail) ? undefined : false;
  } catch (error) {
    report(error);
    return deny(link, 'refused', 'Something went wrong in the last check.');
  }
});

/** A linked request goes out only if it needed no answer, or got one and is still what was approved. */
function maySend(link, detail) {
  const { ctx, step } = link;
  if (link.denied) return false;
  // Another extension can hide a hook from this one, and then nobody was asked.
  if ((link.guarded || ctx.confirm) && !link.approved) return deny(link, 'refused', 'Nobody could be asked about it.');
  if (step.closed && !link.followUp) return deny(link, step.closed, 'The step had already ended.');
  if (link.approved) {
    if (link.used) return deny(link, 'changed', 'The approval was already used.');
    link.used = true;
    // A listener that stops the event would hide it from the comparison below, so compare here as well.
    const { fetch } = ctx;
    ctx.fetch = (...args) => {
      if (isAsApproved(link)) return fetch(...args);
      throw new DOMException('Changed after it was approved.', 'AbortError');
    };
  }
  queueMicrotask(() => {
    if (detail.cancelled || link.sendEvent?.defaultPrevented || link.denied) return;
    link.sent = true;
    changed();
  });
  return true;
}

function isAsApproved(link) {
  if (link.denied) return false;
  if (link.print === printRequest(link.ctx.request)) return true;
  return deny(link, 'changed', 'Something on the page changed the request after it was approved.');
}

// Extensions and page listeners can rewrite a request in htmx:before:request. On window this runs after them.
function compareBeforeSending(event) {
  const link = links.get(event.detail?.ctx);
  if (!link?.approved) return;
  try {
    if (!isAsApproved(link)) event.preventDefault();
  } catch (error) {
    report(error);
    event.preventDefault();
    deny(link, 'refused', 'Something went wrong in the last check.');
  }
}

onStart(() => window.addEventListener(htmxEvent('htmx:before:request'), compareBeforeSending));

// An `every` request that was configured while a set's request was held carries the field's old value. Sent after the
// approval, it would undo what was approved (§8.2).
const pollsDuringHold = new WeakMap();

function noteStalePoll(ctx) {
  if (ctx.sourceEvent?.type !== 'every') return;
  const held = [...inFlight].filter(link => link.held && link.step.do === 'set' && link.owner === ctx.sourceElement);
  if (held.length) pollsDuringHold.set(ctx, held);
}

const isStalePoll = ctx => (pollsDuringHold.get(ctx) ?? []).some(({ approved }) => approved);

/**
 * The backstop of §10.3, for a step that expects its request to be held and hasn't asked before dispatch. If the
 * browser is about to follow the link or submit the form itself, nobody has approved that. Returns a function that
 * takes the listeners away again.
 */
function guardNative(step) {
  const guard = event => {
    if (event.defaultPrevented || !goesNative(event)) return;
    event.preventDefault();
    step.wentNative = true;
    for (const link of step.links) if (link.settle) deny(link, 'needs-person', 'The browser would have sent it as well.');
  };
  const types = ['click', 'submit'];
  for (const type of types) window.addEventListener(type, guard);
  return () => {
    for (const type of types) window.removeEventListener(type, guard);
  };
}

/** The request the browser makes if nobody prevents this event: { method, url }, or null. */
function goesNative({ type, target, submitter }) {
  if (!(target instanceof Element)) return null;
  if (type === 'submit') return nativeSubmit(target, submitter);
  const link = target.closest('a[href]');
  return link && followRequest(link);
}

/** The address a step's native link or form takes the document to, or null (§9.6). */
function nativeAddress({ events }) {
  for (const event of events) {
    if (event.defaultPrevented || event.type === 'invalid') continue;
    const request = goesNative(event);
    const from = event.type === 'submit' ? event.target : event.target.closest('a[href]');
    const target = event.submitter?.getAttribute('formtarget') ?? from?.getAttribute('target') ?? '';
    const staysHere = target === '' || /^_(self|top|parent)$/i.test(target);
    if (request && staysHere && !from.hasAttribute('download')) return request.url;
  }
  return null;
}
