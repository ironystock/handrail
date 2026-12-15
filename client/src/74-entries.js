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
  name: domOf(el).getAttribute('name'), values: valuesOf(el), label: cut(entryLabel(el), LABEL_MAX) || null,
  options: optionLabels(el), secret: isSecret(el) || (el.localName === 'select' && [...el.selectedOptions].some(isSecretOption)),
  agent: agents.has(el), isToggle: ['checkbox', 'radio'].includes(el.type), isSent: isSentField(el, submitter), isEmpty: el.type === 'select-multiple' && el.selectedOptions.length === 0
}));

/** What a field sends, as htmx and the browser do: each chosen option, and a checkbox or radio button only when ticked. */
const valuesOf = el => el.localName === 'select' ? [...el.selectedOptions].map(one => one.value)
  : ['checkbox', 'radio'].includes(el.type) && !el.checked ? [] : [el.value];

/** The words for a field's values. A hidden option lends none, and a radio button is named like an option. */
const optionLabels = el => el.localName === 'select'
  ? [...el.selectedOptions].map(one => ({ label: markedBy(one, 'hidden') ? '' : clean(one.label), value: one.value }))
  : isRadio(el) ? [{ label: elementLabel(el), value: el.value }] : [];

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
 * `pairs` is [[name, value, came from a field, holds a secret]]. Gives [{ label, name, value, setByAgent? }]. With
 * `isPrivate`, the request comes from under a secret mark, so what it adds to its fields, such as hx-vals, is as secret
 * as its path (§10.2). `written` is from writtenNames. A multiple select that an agent emptied sends nothing, and comes
 * last. Each value a field sends is matched once, so a multiple select's second value keeps its label.
 */
function describeEntries(pairs, fields, isPrivate, written = new Set()) {
  const left = new Map(fields.map(field => [field, [...field.values]]));
  const entries = pairs.map(([name, value, fromField, holdsSecret = false]) => {
    const text = textOf(value);
    const named = fromField ? fields.filter(field => field.name === name) : [];
    const same = named.filter(({ isSent }) => isSent);
    const holders = named.filter(one => left.get(one).includes(text));
    const field = holders.find(one => one.isSent) ?? same.find(one => left.get(one).length) ?? same[0];
    const values = left.get(field) ?? [];
    values.splice(Math.max(0, values.indexOf(text)), 1);
    const isMasked = holdsSecret
      || (named.length ? named.some(({ secret }) => secret) : isPrivate || isSecretEntry(name, fromField && !written.has(name) ? text : ''));
    const option = field?.options.find(one => one.value === text);
    // A chosen option says what it is even where its value is empty.
    const shown = isMasked ? (text === '' && !option ? '' : SECRET) : choiceText(option?.label, text);
    const entry = { label: field?.label ?? null, name, value: shown };
    // Where it can't be told which field sent it, any of them that an agent set marks it.
    if (field?.agent || (holders.length ? holders : named).some(one => one.agent)) entry.setByAgent = true;
    return entry;
  });
  const emptied = fields.filter(({ agent, isSent, isEmpty }) => agent && isSent && isEmpty);
  return [...entries, ...emptied.map(({ label, name }) => ({ label, name, value: '', setByAgent: true }))];
}

/** The entries of an htmx request as it will be sent: its query string and its body. */
function requestEntries({ action, body }, fields, isPrivate, written) {
  // For GET and DELETE htmx has moved the fields into the query string.
  const query = [...(toUrl(action)?.searchParams ?? [])].map(([name, value]) => [name, value, body === null]);
  const text = textOfBody(body, fields, written);
  let sent = [];
  if (text !== null) sent = textEntries(text, fields, written, body instanceof URLSearchParams ? CUT : AS_IS);
  else if (body instanceof FormData || body instanceof URLSearchParams) sent = [...body].map(pair => [...pair, true]);
  else if (body != null) sent = [['(body)', 'data that can\'t be shown', false]];
  return describeEntries([...query, ...sent], fields, isPrivate, written);
}

/**
 * How a text and a secret are compared. A script's text body in a form that isn't multipart reaches the client cut up
 * by URLSearchParams, at each & and =, with + and %XX decoded. So the secret is cut up the same way, and both lose & and =.
 */
const AS_IS = { text: text => text, secret: value => value };
const CUT = { text: text => text.replace(/[&=]/g, ''),
  secret: value => [...new URLSearchParams(value)].flat().join('').replace(/[&=]/g, '') };

/**
 * A page script's text body, or null when the body is fields. One that htmx has cut up is put together again: it
 * starts like JSON, or it is only names and one of them holds a secret.
 */
function textOfBody(body, fields, written) {
  if (typeof body === 'string') return body;
  const [first] = body instanceof URLSearchParams ? body.keys() : [];
  if (first === undefined || written.has(first) || fields.some(({ name }) => name === first)) return null;
  const text = [...body].map(([name, value]) => value === '' ? name : `${name}=${value}`).join('&');
  const isNames = [...body.values()].every(value => value === '');
  return /^\s*[{[]/.test(first) || (isNames && holdsSecret(text, fields, CUT)) ? text : null;
}

/** A JSON object is an entry for each key, its other values JSON text. Any other text is one entry. */
function textEntries(text, fields, written, how) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch { /* other text */ }
  if (!isObject(parsed)) {
    return [['(body)', text, false, holdsSecret(text, fields, how) || (parsed !== undefined && holdsSecret(JSON.stringify(parsed), fields, how))]];
  }
  return Object.entries(parsed).map(([name, value]) => {
    const own = typeof value === 'string' ? value : JSON.stringify(value);
    // A field's own value is judged as a field's. What the page wrote is shown (§10.2).
    const isField = (value === null || typeof value !== 'object') && fields.some(field => field.name === name);
    return [name, own, true, !isField && !written.has(name) && holdsSecret(own, fields, how)];
  });
}

/** A secret field's value is in the text, as it is or as JSON writes it. From `fields` as they were, and the page now. */
function holdsSecret(text, fields, how) {
  const within = how.text(text);
  const now = [...document.querySelectorAll(FIELDS)].filter(el => isSecret(el) || (el.localName === 'select' && [...el.selectedOptions].some(isSecretOption)));
  // A secret checkbox or radio button hides whether it is ticked, not its value, which is often just "on".
  const isToggle = el => ['checkbox', 'radio'].includes(el.type);
  return [...fields.filter(({ secret, isToggle: toggle }) => secret && !toggle).flatMap(({ values }) => values),
    ...now.filter(el => !isToggle(el)).flatMap(valuesOf)]
    .some(value => value !== '' && [value, JSON.stringify(value).slice(1, -1)].some(one => {
      const secret = how.secret(one);
      return secret !== '' && within.includes(secret);
    }));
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

/**
 * The request as a string, to compare with later. A copy, because an extension can edit the body in place. The address
 * as fetch will resolve it: a relative one moves with the page's own address and <base>.
 */
const printRequest = ({ method, action, body }) => JSON.stringify([method, toUrl(action)?.href ?? action, bodyPrint(body)]);
