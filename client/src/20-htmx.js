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

/** An event that starts at el reaches the listener of this trigger spec. */
function reaches(spec, el) {
  try {
    if (spec.target && !el.matches(spec.target)) return false;
  } catch {
    return false;
  }
  if (!spec.from || spec.from === 'self') return true;
  if (spec.from === 'outside') return false;
  return (spec.listeners ?? []).some(({ fromElt }) =>
    fromElt === window || (fromElt instanceof Node && domOf(fromElt).contains(el)));
}

/** htmx listens for an event called `test(name)` that starts at el, on el's own behalf. */
function listensFor(el, test) {
  return isLive(el) && (el._htmx.triggerSpecs ?? []).some(spec =>
    test(spec.name.replace(/\[.*$/, '')) && reaches(spec, el));
}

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

/** The control, what it activates or the owner of the request is under a secret mark. */
const isPrivateUse = ({ el, acted }, owner = null) => [el, acted?.el, owner].some(one => markedBy(one, 'secret') !== null);

/** §5.6: method and path, never the query string. Another origin comes before the path. */
function requestText(control) {
  const { request } = control;
  if (!request) return null;
  const { origin, pathname } = request.url;
  const foreign = origin === location.origin ? '' : origin;
  // Under a secret mark the path can be the secret, as in /codes/ABC-123.
  const path = isPrivateUse(control, request.owner) ? `${foreign && '/'}${SECRET}` : pathname;
  return `${request.method} ${foreign}${path}`;
}
