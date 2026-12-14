// 74-entries: what is about to be sent, as a person or a rule may see it, and as it is compared later (§10.3).

/**
 * The fields that htmx collects for a request, with what a person calls them. Read when the request is configured: a
 * morph could put another row's label on this row's request. `agent` marks what an agent has set. Fields that aren't
 * sent are in it only for their secrecy.
 */
function fieldsFor({ sourceElement, sourceEvent, request }) {
  const found = new Set(domOf(request.form)?.elements ?? []);
  const add = el => {
    if (el instanceof Element) for (const one of [el, ...domOf(el).querySelectorAll('[name]')]) found.add(one);
  };
  if (sourceElement !== document.body) add(sourceElement);
  const include = api.attributeValue(sourceElement, 'hx-include');
  if (include) {
    try {
      for (const el of window.htmx.findAll(sourceElement, include)) add(el);
    } catch { /* htmx has already failed on it */ }
  }
  return readFields(found, sourceEvent?.submitter ?? sourceElement);
}

const readFields = (elements, submitter) => [...elements].filter(el => domOf(el).getAttribute('name')).map(el => ({
  name: domOf(el).getAttribute('name'), value: el.value, label: cut(entryLabel(el), LABEL_MAX) || null,
  options: el.localName === 'select' ? [...el.selectedOptions].map(one => ({ label: clean(one.label), value: one.value })) : [],
  secret: isSecret(el) || (el.localName === 'select' && [...el.selectedOptions].some(isSecretOption)),
  agent: agents.has(el), isSent: isSentField(el, submitter), isEmpty: el.type === 'select-multiple' && el.selectedOptions.length === 0
}));

/** The browser and htmx both send a field like this. A button only when it is the one that was used. */
function isSentField(el, submitter) {
  if (domOf(el).matches(':disabled') || domOf(el).closest('datalist')) return false;
  if (['checkbox', 'radio'].includes(el.type)) return el.checked;
  return isField(el) || el === submitter || !domOf(el).matches('button,input');
}

/** A radio button's entry is named by its group, and its value says which one. */
const entryLabel = el => isRadio(el) ? regionLabel(groupBox([el]) ?? el) || elementLabel(el) : elementLabel(el);

/** An entry that belongs to no field the client knows may still be a secret one: by its name, or as `copy`, because a script can copy a value. */
const isSecretEntry = (name, copy) => [...document.querySelectorAll(FIELDS)].some(el =>
  isSecret(el) && (el.getAttribute('name') === name || (copy !== '' && el.value === copy)));

/** The names that the page itself wrote for a request, in its address and hx-vals. A secret that has the same value is chance, or an agent's doing. */
const writtenNames = ({ request, vals }) =>
  new Set([...toUrl(request.action)?.searchParams.keys() ?? [], ...Object.keys(vals ?? {})]);

const textOf = value => value instanceof File ? value.name : String(value);

/**
 * `pairs` is [[name, value, came from a field]]. Gives [{ label, name, value, setByAgent? }]. With `isPrivate`, the request
 * comes from under a secret mark, so what it adds to its fields, such as hx-vals, is as secret as its path (§10.2).
 * `written` is from writtenNames. A multiple select that an agent emptied sends nothing, and comes last.
 */
function describeEntries(pairs, fields, isPrivate, written = new Set()) {
  const used = new Set();
  const entries = pairs.map(([name, value, fromField]) => {
    const text = textOf(value);
    const named = fromField ? fields.filter(field => field.name === name) : [];
    const same = named.filter(({ isSent }) => isSent);
    const free = same.filter(field => !used.has(field));
    const field = free.find(one => one.value === text) ?? free[0] ?? same[0];
    used.add(field);
    const isMasked = named.length ? named.some(({ secret }) => secret) : isPrivate || isSecretEntry(name, fromField && !written.has(name) ? text : '');
    const shown = choiceText(field?.options.find(one => one.value === text)?.label, text);
    const entry = { label: field?.label ?? null, name, value: isMasked && text !== '' ? SECRET : shown };
    if (field?.agent || same.some(one => one.agent && one.value === text)) entry.setByAgent = true;
    return entry;
  });
  const emptied = fields.filter(({ agent, isSent, isEmpty }) => agent && isSent && isEmpty);
  return [...entries, ...emptied.map(({ label, name }) => ({ label, name, value: '', setByAgent: true }))];
}

/** The entries of an htmx request as it will be sent: its query string and its body. */
function requestEntries({ action, body }, fields, isPrivate, written) {
  // For GET and DELETE htmx has moved the fields into the query string.
  const query = [...(toUrl(action)?.searchParams ?? [])].map(([name, value]) => [name, value, body === null]);
  let sent = [];
  if (body instanceof FormData || body instanceof URLSearchParams) sent = [...body].map(pair => [...pair, true]);
  else if (body != null) sent = [['(body)', typeof body === 'string' ? body : 'data that can\'t be shown', false]];
  return describeEntries([...query, ...sent], fields, isPrivate, written);
}

/** What a direct action sends, or gives to the page's code or a message, as pairs. null when it sends nothing. */
function directPairs(step, { native, script, senders }) {
  const query = [...native?.url.searchParams ?? []].map(([name, value]) => [name, value, false]);
  if (!submits(step)) return native && query;
  if (!native && !script && senders.length === 0) return null;
  const sent = readForm(stepForm(step), stepSubmitter(step)).map(pair => [...pair, true]);
  return native?.method === 'GET' ? sent : [...query, ...sent]; // a GET form replaces the query string
}

const directFields = step => submits(step) ? readFields(new Set(domOf(stepForm(step)).elements), stepSubmitter(step)) : [];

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

/** The request as a string, to compare with later. A copy, because an extension can edit the body in place. */
const printRequest = ({ method, action, body }) => JSON.stringify([method, action, bodyPrint(body)]);
