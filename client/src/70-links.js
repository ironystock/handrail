// 70-links: tying each htmx request to the step that caused it, and the header that says so (§9.1, §12).

const HEADER = 'HX-Handrail';

/** ctx -> link. A link lasts as long as the document, even when its step has ended. */
const links = new WeakMap();
/** Links whose request hasn't ended. */
const inFlight = new Set();

/**
 * A link: { ctx, step, followUp, owner, ended }, and as the request goes on:
 * - denied: { code, message } when the client stopped it (78-hold.js)
 * - approved, approvedBy: what let it through
 * - sent: htmx has handed it to fetch
 * - result: what became of it (86-outcomes.js), once ended
 */
function makeLink(detail, { step, followUp }) {
  const { ctx } = detail;
  // After a swap that removes the owner, htmx points ctx.sourceElement at the target instead (htmx.js:1317-1319).
  const link = { ctx, step, followUp, owner: ctx.sourceElement, config: detail, configEvent: null, sendEvent: null,
    swap: null, toggling: [], toggled: [], before: null, denied: null, approved: false, approvedBy: null, sent: false,
    ended: false, broken: false, stopper: new AbortController() };
  links.set(ctx, link);
  inFlight.add(link);
  step.links.push(link);
  return link;
}

/** A person's request must not carry the header, and any other spelling would be merged into ours (§12). */
function setHeader({ request }, isLinked) {
  request.headers ??= {};
  const { headers } = request;
  if (headers instanceof Headers) {
    headers.delete(HEADER);
    if (isLinked) headers.set(HEADER, 'agent');
    return;
  }
  for (const name of Object.keys(headers)) if (name.toLowerCase() === HEADER.toLowerCase()) delete headers[name];
  if (isLinked) headers[HEADER] = 'agent';
}

onHook('htmx_config_request', (el, detail) => {
  const { ctx } = detail;
  let link = null;
  try {
    const cause = causeOf(ctx);
    setHeader(ctx, cause !== null);
    if (!cause) {
      noteStalePoll(ctx);
      return undefined;
    }
    link = makeLink(detail, cause);
    queueMicrotask(() => afterConfig(link));
    if (prepare(link)) return undefined;
  } catch (error) {
    report(error);
    // An agent's request that can't be checked doesn't go out. A person's is left alone.
    if (!link && !dispatching && inFlight.size === 0) return undefined;
    if (link) deny(link, 'refused', 'Something went wrong while this request was being checked.');
  }
  return false;
});

/** htmx has configured the request, and by now has queued it, begun it, run its js: code or given up on it. */
function afterConfig(link) {
  const { ctx, config, configEvent } = link;
  if (link.ended || ctx.status !== 'created') return;
  if (link.denied) end(link);
  else if (config.cancelled || configEvent?.defaultPrevented) end(link, outcomes.cancelled());
  else if (ctx.request.method === 'DIALOG' || isScript(ctx.request.action)) end(link, outcomes.nothingToSend());
  else {
    link.queue = queueOf(link.owner);
    endDropped();
  }
}

/** Requests that htmx's queue let go of. Nothing says so: they are still "created" when the whole queue is empty. */
function endDropped() {
  for (const link of inFlight) {
    if (link.queue !== undefined && link.ctx.status === 'created' && !isOccupied(link.queue)) {
      end(link, outcomes.dropped());
    }
  }
}

/** A linked request is over. `result` is from 86-outcomes.js. */
function end(link, result = link.result ?? outcomeOf(link)) {
  if (link.ended) return;
  link.ended = true;
  link.result = result;
  inFlight.delete(link);
  if (link.step.over) announceLate(link);
  changed();
}

onHook('htmx_finally_request', (el, { ctx }) => {
  const link = links.get(ctx);
  if (!link || link.ended) return;
  link.result = outcomeOf(link); // now, while the context says what happened
  const address = leavingFor(ctx);
  if (address) leave(address, link.isPrivate);
  queueMicrotask(() => end(link));
});

// hx-sse holds htmx:finally:request until the stream ends, which may be minutes away (§9.4).
onHook('htmx_before_response', (el, { ctx }) => {
  const link = links.get(ctx);
  if (link && isStream(ctx) && ctx.response.status < 400) queueMicrotask(() => end(link, outcomes.streaming(link)));
});

// A malformed HX-Trigger throws inside htmx, and htmx:finally:request never comes. The step still times out (§9.4),
// but what people do on the page afterwards must not be taken for a follow-up.
onHook('htmx_error', (el, detail) => {
  if (detail.ctx) return;
  for (const link of inFlight) if (link.owner === el && link.ctx.response && !link.result) link.broken = true;
});

/** The event objects are the only place that shows a listener's preventDefault() (§9.4). */
function noteHtmxEvent(event) {
  const link = links.get(event.detail?.ctx);
  if (!link) return;
  if (event.type.endsWith('request')) link[event.type.includes('config') ? 'configEvent' : 'sendEvent'] = event;
  else link.swap = event;
}

/** htmx's own name for one of its events: the colons follow metaCharacter. */
const htmxEvent = name => name.replace(/:/g, window.htmx.config.metaCharacter || ':');

onStart(() => {
  for (const name of ['htmx:config:request', 'htmx:before:request', 'htmx:before:swap']) {
    window.addEventListener(htmxEvent(name), noteHtmxEvent, true);
  }
});

// When an extension cancels a swap, htmx fires no event for it.
onHook('htmx_before_swap', (el, detail) => {
  const link = links.get(detail.ctx);
  if (link) link.swap = { detail };
});
