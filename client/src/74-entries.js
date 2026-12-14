// 74-entries: what is about to be sent, as a person or a rule may see it, and as it is compared later (§10.3).

/**
 * The fields that htmx collects for a request, with what a person calls them. Read when the request is configured: a
 * morph could put another row's label on this row's request. `agent` marks what this call has set.
 */
function fieldsFor({ sourceElement, request }, call) {
  const found = new Set(request.form?.elements ?? []);
  const add = el => {
    if (el instanceof Element) for (const one of [el, ...el.querySelectorAll('[name]')]) found.add(one);
  };
  if (sourceElement !== document.body) add(sourceElement);
  const include = api.attributeValue(sourceElement, 'hx-include');
  if (include) {
    try {
      for (const el of window.htmx.findAll(sourceElement, include)) add(el);
    } catch { /* htmx has already failed on it */ }
  }
  return readFields(found, call);
}

const readFields = (elements, call) => [...elements].filter(el => el.getAttribute('name')).map(el => ({
  name: el.getAttribute('name'), value: el.value, label: cut(entryLabel(el), LABEL_MAX) || null,
  secret: isSecret(el), agent: wasSetBy(call, el)
}));

/** A radio button's entry is named by its group, and its value says which one. */
const entryLabel = el => isRadio(el) ? regionLabel(groupBox([el]) ?? el) || elementLabel(el) : elementLabel(el);

/** A value that belongs to no field the client knows may still be a secret one: a script can copy it. */
const isSecretEntry = (name, text) => text !== '' && [...document.querySelectorAll(FIELDS)].some(el =>
  isSecret(el) && (el.getAttribute('name') === name || el.value === text));

const textOf = value => value instanceof File ? value.name : String(value);

/**
 * `pairs` is [[name, value, came from a field]]. Gives [{ label, name, value, setByAgent? }]. With `isPrivate`, the request
 * comes from under a secret mark, so what it adds to its fields, such as hx-vals, is as secret as its path (§10.2).
 */
function describeEntries(pairs, fields, isPrivate) {
  const used = new Set();
  return pairs.map(([name, value, fromField]) => {
    const text = textOf(value);
    const same = fromField ? fields.filter(field => field.name === name) : [];
    const free = same.filter(field => !used.has(field));
    const field = free.find(one => one.value === text) ?? free[0] ?? same[0];
    used.add(field);
    const isMasked = field ? same.some(({ secret }) => secret) : isPrivate || isSecretEntry(name, text);
    const entry = { label: field?.label ?? null, name, value: isMasked && text !== '' ? SECRET : text };
    if (field?.agent || same.some(one => one.agent && one.value === text)) entry.setByAgent = true;
    return entry;
  });
}

/** The entries of an htmx request as it will be sent: its query string and its body. */
function requestEntries({ action, body }, fields, isPrivate) {
  // For GET and DELETE htmx has moved the fields into the query string.
  const query = [...(toUrl(action)?.searchParams ?? [])].map(([name, value]) => [name, value, body === null]);
  let sent = [];
  if (body instanceof FormData || body instanceof URLSearchParams) sent = [...body].map(pair => [...pair, true]);
  else if (body != null) sent = [['(body)', typeof body === 'string' ? body : 'data that can\'t be shown', false]];
  return describeEntries([...query, ...sent], fields, isPrivate);
}

/** What the browser would send for a direct action, as pairs, or null when it sends nothing. */
function nativePairs(step, native) {
  if (!native) return null;
  const query = [...native.url.searchParams].map(([name, value]) => [name, value, false]);
  if (step.do === 'follow') return query;
  const form = stepForm(step);
  const sent = [...new FormData(form, stepSubmitter(step))].map(pair => [...pair, true]);
  return native.method === 'GET' ? sent : [...query, ...sent]; // a GET form replaces the query string
}

const nativeFields = (step, call) =>
  step.do === 'follow' ? [] : readFields(new Set(stepForm(step).elements), call);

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
  ? [name, value.name, value.size, value.type, value.lastModified] : [name, value]);

/** The request as a string, to compare with later. A copy, because an extension can edit the body in place. */
const printRequest = ({ method, action, body }) => JSON.stringify([method, action, bodyPrint(body)]);
