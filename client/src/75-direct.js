// 75-direct: what a direct action sends, and a request as it is described and as it is compared later (§10.3).

/** What a direct action sends, or gives to the page's code or a message, as pairs. null when it sends nothing. */
function directPairs(step, seen) {
  const { native, script, senders } = seen;
  const query = [...native?.url.searchParams ?? []].map(([name, value]) => [name, value, false]);
  const form = submits(step) ? stepForm(step) : null;
  const { els, vals } = addedFor(step, seen);
  // hx-vals replaces what has its name, in what the code or the message gets. A native request sends the form as it is.
  const isKept = ([name]) => native || !vals.some(pair => pair[0] === name);
  const added = [...readFields(els, stepSubmitter(step)).filter(({ isSent }) => isSent)
    .flatMap(({ name, values }) => values.map(value => [name, value, true])).filter(isKept), ...vals];
  if (!form) return native ? [...query, ...added] : added.length ? added : null;
  if (!native && !script && senders.length === 0) return null;
  const sent = readForm(form, stepSubmitter(step)).map(pair => [...pair, true]).filter(isKept);
  return native?.method === 'GET' ? [...sent, ...added] : [...query, ...sent, ...added]; // a GET form replaces the query string
}

function directFields(step, seen) {
  const form = submits(step) ? stepForm(step) : null;
  return readFields(new Set([...form ? domOf(form).elements : [], ...addedFor(step, seen).els]), stepSubmitter(step));
}

/**
 * What htmx adds to a js: action's or a WebSocket message's entries, from the elements whose code or message it is, as
 * for a request (§10.3): `els`, the fields of hx-include, and of the element's own form unless a `set` is about to change
 * one, that the step's form doesn't have; and `vals`, the pairs of hx-vals. A js: hx-vals is worked out by code as it
 * goes, so it is one entry that can't be shown.
 */
function addedFor(step, { script, senders }) {
  const form = submits(step) ? stepForm(step) : null;
  const submitter = stepSubmitter(step);
  const inForm = new Set(form ? domOf(form).elements : []);
  const els = new Set();
  const vals = [];
  for (const el of new Set([script, ...senders].filter(Boolean))) {
    // htmx gives code the fields of the form around it, but for GET and DELETE only a form's own (htmx.js:484-490).
    const isQuery = el === script && /GET|DELETE/.test(api.determineMethodAndAction(el, { submitter }).method);
    const around = isQuery ? (domOf(el).matches('form') ? el : null) : formOf(el) ?? domOf(el).closest('form');
    const own = step.do === 'set' ? null : around;
    for (const one of [...own ? domOf(own).elements : [], ...includedBy(el)]) if (!inForm.has(one)) els.add(one);
    const text = api.attributeValue(el, 'hx-vals');
    let parsed = null;
    try {
      if (text && !/^(js|javascript):/.test(text)) parsed = api.HCON.parse(text);
    } catch { /* htmx fails on it too */ }
    if (isObject(parsed)) vals.push(...Object.entries(parsed).map(([name, value]) => [name, typeof value === 'string' ? value : JSON.stringify(value), false]));
    else if (text) vals.push(['(hx-vals)', 'data that can\'t be shown', false]);
  }
  return { els, vals };
}

/** Method, path and any foreign origin. Never the query string, and not a path that may be the secret (§10.2). */
function describeRequest(method, address, isPrivate) {
  const url = toUrl(address);
  const out = { method, path: isPrivate ? SECRET : url?.pathname ?? '' };
  if (url && url.origin !== location.origin) out.origin = url.origin;
  return out;
}

/** Objects that can't be read are compared by identity. */
const bodyNumbers = new WeakMap();
let lastBody = 0;

function bodyPrint(body) {
  if (body == null) return null;
  if (body instanceof URLSearchParams || typeof body === 'string') return String(body);
  if (body instanceof FormData) return pairsPrint([...body]);
  if (!bodyNumbers.has(body)) bodyNumbers.set(body, ++lastBody);
  return ['object', bodyNumbers.get(body)];
}

const pairsPrint = pairs => pairs.map(([name, value]) => value instanceof File
  ? [name, value.name, value.size, value.type, value.size && value.lastModified] : [name, value]); // an empty file field says now

/**
 * The request as a string, to compare with later. A copy, because an extension can edit the body in place. The address
 * as fetch will resolve it: a relative one moves with the page's own address and <base>.
 */
const printRequest = ({ method, action, body }) => JSON.stringify([method, toUrl(action)?.href ?? action, bodyPrint(body)]);
