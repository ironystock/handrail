// 89-leaving: how the document leaves, with form.submit() and the Navigation API; and messages over a WebSocket (§9.6,
// §10.3 "Backstop"). 77-guard.js does the judging.

/** True while the client itself reads a form, which fires `formdata` too. */
let isReading = false;

function readForm(form, submitter) {
  isReading = true;
  try {
    return [...new FormData(form, submitter)];
  } finally {
    isReading = false;
  }
}

/** A form's entries are being collected: for its submit event, for form.submit(), or for a script that only reads them. */
function noteEntries(event, cause) {
  if (isReading || unprompted.has(event)) return; // the browser's own, for a submit that is known already
  const { target: form, formData: data } = event;
  const before = departures.get(form);
  if (before?.isOpen && !before.event.defaultPrevented) {
    before.data = data; // the last one is the browser's own
    return;
  }
  const act = submitAct(form, null);
  cause ??= isCovered(act) ? lateCause(event) : null;
  const known = { cause, act, data, isJudged: !cause, isOpen: false };
  departures.set(form, known);
  if (cause && whyStopped(cause, act, [...data])) waitFor(known);
}

/** Form entries as they travel: a GET form's files are only names, and line breaks have one form. */
const wirePrint = pairs => JSON.stringify(pairs.map(([name, value]) =>
  [name, value instanceof File ? value.name : value].map(text => text.replace(/\r\n?/g, '\n'))));

/** What the browser is about to request is what was approved, also after the page's `formdata` listeners (§10.3). */
function leavesAsApproved({ method, href, entries }, { destination, formData }) {
  const [to, approved] = [destination.url, href].map(one => new URL(one));
  if (to.origin !== approved.origin || to.pathname !== approved.pathname) return false;
  if ((method === 'POST') !== (formData !== null)) return false;
  if (method === 'POST' && to.search !== approved.search) return false;
  return entries === null || document.characterSet !== 'UTF-8' || entries.includes(wirePrint([...formData ?? to.searchParams]));
}

/** The document is about to leave by a link or form. The last look, where the browser has the Navigation API. */
function guardNavigate(event) {
  const { sourceElement: source, userInitiated } = event;
  if (!(source instanceof Element) || !event.cancelable || event.destination.sameDocument) return;
  const el = source instanceof HTMLFormElement || ['a', 'area'].includes(source.localName) ? source : formOf(source);
  let known = departures.get(el);
  departures.delete(el);
  if (!known && !userInitiated && el !== null) { // its own events were hidden from the client
    const act = el instanceof HTMLFormElement ? submitAct(el, source === el ? null : source) : linkAct(el);
    const cause = dispatching ? { step: dispatching, followUp: false } : runningCause(event) ?? (isCovered(act) ? lateCause(event) : null);
    known = cause && { cause, act, isJudged: false };
  }
  if (!known || (known.isJudged && !known.granted)) return;
  if (!known.isJudged) judge(known, () => [...known.data ?? []], () => event.preventDefault());
  if (known.isJudged && known.granted && !leavesAsApproved(known.granted, event)) {
    event.preventDefault();
    stopped(known.cause, known.act, 'changed', CHANGED);
  }
  judged(known);
}

onStart(() => {
  if (typeof NavigateEvent === 'function' && 'sourceElement' in NavigateEvent.prototype) {
    window.navigation.addEventListener('navigate', guardNavigate);
  }
});

/** hx-ws is about to send. Nothing can hold a message, so one that the step wasn't judged for is stopped. */
onHook('htmx_ws_before_message_outgoing', el => {
  const cause = messageCause(el);
  if (!cause) return undefined;
  const { step, followUp } = cause;
  if (!followUp && step.closed) {
    stopped(cause, null, step.closed, 'The step had already ended.');
    return false;
  }
  if ((!followUp && step.senders.delete(el)) || (step.call.rules.allow === null && !markOf(el))) {
    if (!followUp) step.hasSent = true;
    return undefined;
  }
  stopped(cause, null, 'needs-person', 'It would have sent a message that nobody was asked about. Ask the person to do it.');
  return false;
});

/**
 * The cause of a message, from the event it is for. Without one, such as for `load` in new content or a second message for
 * one event, as for a request: the follow-up window, then rule 5 of §9.1 for a marked sender.
 */
function messageCause(el) {
  const cause = takeMessage(el);
  if (cause !== undefined) return cause;
  const link = openWindow();
  if (link) return { step: link.step, followUp: true };
  return markOf(el) ? lateCause(null) : null;
}

/** Where a step's native link or form takes the document, as { url, from }, or null (§9.6). */
function nativeAddress({ events }) {
  for (const event of events) {
    if (event.defaultPrevented || event.type === 'invalid' || !(event.target instanceof Element)) continue;
    const from = event.type === 'submit' ? event.target : activatedBy(event.target);
    if (!from || (event.type === 'click' && !isLink(from)) || departures.get(from)?.isJudged === false) continue;
    const request = event.type === 'submit' ? nativeSubmit(from, event.submitter) : followRequest(from);
    const target = event.submitter?.getAttribute('formtarget') ?? domOf(from).getAttribute('target') ?? '';
    const staysHere = target === '' || /^_(self|top|parent)$/i.test(target);
    if (request && staysHere && !domOf(from).hasAttribute('download')) return { url: request.url, from };
  }
  return null;
}
