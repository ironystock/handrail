// 20-htmx: what htmx has wired up, and the request that using a control would make (§5.1, §5.6).

const VERB_ATTRIBUTES = ['action', 'get', 'post', 'put', 'patch', 'delete', 'query'];
// Events that come without anyone using the control.
const UNASKED = ['load', 'revealed', 'intersect', 'every'];

/** A selector for elements with an htmx request attribute. */
function requestSelector() {
  const { prefix } = window.htmx.config;
  return VERB_ATTRIBUTES.flatMap(verb => prefix ? [`[hx-${verb}]`, `[${prefix}${verb}]`] : [`[hx-${verb}]`]).join(',');
}

/**
 * htmx has initialized el. This reads the property and never calls htmxProp(), which would create it. An element
 * htmx hasn't initialized, such as one under [hx-ignore], is a plain element (§5.1).
 */
function isLive(el) {
  return el._htmx?.initialized === true;
}

// These reach a listener on an ancestor only in the capture phase.
const QUIET_EVENTS = ['toggle', 'close', 'cancel'];

/** The event that a trigger spec is for, without its filter. */
const eventName = ({ name }) => name.replace(/\[[^]*$/, '');

/** An event called `name` that starts at `start` reaches this trigger of owner's. */
function hears(spec, owner, name, start) {
  if (eventName(spec) !== name) return false;
  if (spec.from === 'self' && start !== owner) return false;
  try { // start can be window, which has neither
    if (spec.from === 'outside' && domOf(owner).contains(start)) return false;
    if (spec.target && !domOf(start).matches(spec.target)) return false;
  } catch {
    return false;
  }
  return (spec.listeners ?? []).some(({ fromElt, capture }) => fromElt === start
    || ((capture || !QUIET_EVENTS.includes(name)) && (fromElt === window || (start instanceof Node && Boolean(domOf(fromElt).contains?.(start))))));
}

/** One of el's triggers is for an event called `test(name)` that starts at el itself. */
const hearsOwn = (el, test) => (el._htmx.triggerSpecs ?? []).some(spec =>
  test(eventName(spec)) && hears(spec, el, eventName(spec), el));

/** htmx makes a request of el's when such an event starts at el. */
const listensFor = (el, test) => isLive(el) && hearsOwn(el, test);

/** An element that sends over a WebSocket when it hears one of its triggers (hx-ws). Nothing can hold that. */
const isSender = el => el._htmx?.ws?.sendInitialized === true;

const sendsMessage = (el, test) => isSender(el) && hearsOwn(el, test);

const isClick = name => name === 'click';
const isSubmit = name => name === 'submit';
const isUse = name => !UNASKED.includes(name);

function toUrl(address) {
  try {
    return new URL(address, document.baseURI);
  } catch {
    return null;
  }
}

const isScript = action => /^(js|javascript):/i.test((action ?? '').trim());

/**
 * A request: { owner, live, method, url }. `owner` is the element that makes it, and `live` says that htmx sends it.
 * null when nothing is sent: a script action, method="dialog", or a URL that isn't http(s).
 */
function makeRequest(owner, live, method, address) {
  if (isScript(address) || method === 'DIALOG') return null;
  const url = toUrl(address ?? '');
  if (!url || !/^https?:$/.test(url.protocol)) return null;
  return { owner, live, method, url };
}

function htmxRequest(owner, submitter) {
  const { method, action } = api.determineMethodAndAction(owner, { submitter });
  return makeRequest(owner, true, method, action);
}

/**
 * The method of owner's request as htmx makes it, after its boost and hx-config, or null for code, a value that doesn't
 * parse, or an element with no request of its own, such as one with only hx-on (§14.5).
 */
function methodOf(owner, submitter) {
  const { method, action } = api.determineMethodAndAction(owner, { submitter });
  if (isScript(action) || (action == null && !owner._htmx?.boosted)) return null;
  try {
    const ctx = { request: { method } };
    if (owner._htmx?.boosted) api.HCON.merge(owner._htmx.boosted, ctx);
    const config = api.attributeValue(owner, 'hx-config');
    if (config) api.HCON.merge(config, ctx.request);
    return typeof ctx.request.method === 'string' ? ctx.request.method.toUpperCase() : null;
  } catch {
    return null;
  }
}

/** Submitting form with this submitter, or with none. */
function submitRequest(form, submitter) {
  if (listensFor(form, isSubmit)) return htmxRequest(form, submitter);
  return sendsMessage(form, isSubmit) ? null : nativeSubmit(form, submitter);
}

/** The same, when the browser submits it. */
function nativeSubmit(form, submitter) {
  const method = (submitter?.getAttribute('formmethod') || domOf(form).getAttribute('method') || 'get').toUpperCase();
  return makeRequest(form, false, ['GET', 'POST', 'DIALOG'].includes(method) ? method : 'GET',
    submitter?.getAttribute('formaction') || domOf(form).getAttribute('action') || location.href);
}

function followRequest(link) {
  const url = toUrl(link.getAttribute('href'));
  const bare = href => href.split('#')[0];
  if (url?.href.includes('#') && bare(url.href) === bare(location.href)) return null; // moves within the page
  return makeRequest(link, false, 'GET', link.getAttribute('href'));
}

/** The request that using the control makes, as the markup stands now, or null. A prediction, not a promise. */
function requestOf(control) {
  const { el, els, kind, page } = control;
  if (kind === 'form') {
    const button = page.defaultButton(el);
    return submitRequest(el, button && !isHidden(button) ? button : null); // a hidden formaction stays unsaid
  }
  if (control.verbs.includes('press') || kind === 'link') {
    if (listensFor(el, isClick)) return htmxRequest(el);
    if (sendsMessage(el, isClick)) return null;
    if (kind === 'link') return followRequest(el);
    if (control.acted) return control.acted.request;
    const form = isSubmitButton(el) ? formOf(el) : null;
    return form ? submitRequest(form, el) : null;
  }
  const owner = els.find(one => listensFor(one, isUse));
  return owner ? htmxRequest(owner) : null;
}

/**
 * The control, what it activates or the owner of the request is under a secret mark, or belongs to a secret form. For
 * an agent, `isForAgent`, a hidden owner's request is private too. A person and the rule still see its path (§10.1).
 */
const isPrivateUse = ({ el, acted }, owner = null, isForAgent = false) => [el, acted?.el, owner]
  .some(one => one instanceof Element && (markedBy(one, 'secret') !== null || isOwnedBy(one, 'secret')))
  || (isForAgent && owner instanceof Element && isHidden(owner));

/** §5.6: method and path, never the query string. Another origin comes before the path. */
function requestText(control) {
  const { request } = control;
  if (!request) return null;
  const { origin, pathname } = request.url;
  const foreign = origin === location.origin ? '' : origin;
  // Under a secret mark the path can be the secret, as in /codes/ABC-123.
  const path = isPrivateUse(control, request.owner, true) ? `${foreign && '/'}${SECRET}` : pathname;
  return `${request.method} ${foreign}${path}`;
}
