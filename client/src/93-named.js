// 93-named: the definitions of named tools (§14.1-§14.3, §14.5), worked out from the live page whenever they are asked
// for. Nothing here acts or registers; 95-invoke.js runs a tool and 98-renew.js publishes them.

const TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const ROW_PROPERTY = { type: 'string', description: 'The name of the table row or list item, or the whole text of one of its cells.' };

const warnedEls = new WeakMap();
const warnedTexts = new Set();

/** Tell the author, once for each element and text, or each text when el is null. Gives null. */
function warnOnce(el, text) {
  const seen = el === null ? warnedTexts : warnedEls.get(el) ?? warnedEls.set(el, new Set()).get(el);
  if (!seen.has(text)) {
    seen.add(text);
    console.warn(`handrail: ${text}`);
  }
  return null;
}

/**
 * The named tools on the page now: name -> { name, title?, description, inputSchema, annotations, uses }. Each use is
 * one element: { control, verb, fields }. Controls come from this look at the page, so never keep them across an await.
 */
function namedTools(page = readPage()) {
  const byEl = new Map(page.all.flatMap(control => control.els.map(el => [el, control])));
  const found = new Map();
  for (const el of document.querySelectorAll(spellings('tool').selector)) {
    const use = toolUse(el, page, byEl);
    if (use) found.set(use.name, [...found.get(use.name) ?? [], use]);
  }
  const tools = new Map();
  for (const [name, uses] of found) {
    const tool = joinUses(name, uses);
    if (tool) tools.set(name, tool);
  }
  return tools;
}

/** One element's tool, or null. A hidden or unseen one is as if it weren't there, so nothing is said about it. */
function toolUse(el, page, byEl) {
  if (!(el instanceof HTMLElement) || isHidden(el) || !isShown(el)) return null; // not a control, as in <math> (§5.1)
  // A secret one could have its secret in its name or description (§10.2).
  if (isSecret(el)) return warnOnce(el, 'a tool isn\'t published: it is secret.');
  const name = markValue(el, 'tool') ?? '';
  // Only the name the author gave and a fixed reason, never page text (§10.1, §10.2).
  const who = isUnreadable(el) ? 'a tool' : `the tool ${quote(name)}`;
  const isForm = domOf(el).localName === 'form';
  if (!isForm && !domOf(el).matches(requestSelector())) {
    return warnOnce(el, `${who} is ignored: hx-handrail:tool goes on a form or an element with an htmx request attribute.`);
  }
  if (!TOOL_NAME.test(name) || name.startsWith('handrail_')) {
    return warnOnce(el, `${who} isn't published: a name has 1 to 128 of A-Z a-z 0-9 _ - . and doesn't start with handrail_.`);
  }
  const description = clean(markValue(el, 'description')) || namingAttribute(el, 'aria-description');
  if (!description) return warnOnce(el, `${who} isn't published: it has no hx-handrail:description or aria-description.`);
  // Under [hx-ignore], htmx never sends it. A form without a request attribute is the browser's.
  if (domOf(el).matches(requestSelector()) && !isLive(el)) return warnOnce(el, `${who} isn't published: htmx hasn't initialized it.`);
  const control = byEl.get(el);
  const verb = isForm ? 'submit' : control?.verbs.find(one => one === 'press' || one === 'follow');
  if (!verb) return warnOnce(el, `${who} isn't published: an agent can't press it.`);
  const button = isForm ? page.defaultButton(el) : null;
  if (button && (isHidden(button) || !isShown(button))) return null;
  const fields = isForm ? fieldsOf(control, byEl) : [];
  if (!Array.isArray(fields)) return fields ? warnOnce(el, `${who} isn't published: ${fields}`) : null;
  const { row } = control;
  if (row && fields.some(field => field.name === 'row')) return warnOnce(el, `${who} isn't published: it is in a row and has a field named row.`);
  const required = [...(row ? ['row'] : []), ...fields.filter(field => field.required).map(field => field.name)];
  // Built from entries, never by assignment, because a field may be called __proto__.
  const properties = Object.fromEntries([...(row ? [['row', ROW_PROPERTY]] : []), ...fields.map(field => [field.name, field.schema])]);
  const inputSchema = { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false };
  const annotations = hintsOf({ do: verb, control, submitter: button && { el: button } });
  return { name, title: control.label, description, inputSchema, annotations, uses: [{ control, verb, fields }] };
}

/**
 * §14.5, from every request that using the tool can make, as predict() sees them: its owners, ancestors and `from:`
 * listeners included. Only requests that are all GET read; code, a message or a confirm don't.
 */
function hintsOf(step) {
  const seen = predict(step);
  const submitter = stepSubmitter(step);
  const methods = [...seen.owners.map(({ owner }) => methodOf(owner, submitter)), ...(seen.native ? [seen.native.method] : [])];
  const asks = seen.cover !== null;
  const reads = methods.length > 0 && methods.every(method => method === 'GET') && seen.senders.length === 0;
  return { readOnlyHint: reads && !asks, untrustedContentHint: true, consequentialHint: asks || methods.includes('DELETE') };
}

/** Elements with one name are one tool only when each is in a row and they agree (§14.3). */
function joinUses(name, uses) {
  const [first] = uses;
  const print = ({ description, inputSchema }) => JSON.stringify([description, inputSchema]);
  if (uses.length > 1 && !uses.every(use => use.uses[0].control.row && print(use) === print(first))) {
    return warnOnce(null, `the tool ${quote(name)} isn't published: elements that share a name must each be in a row, with the same description and fields.`);
  }
  const tool = { name, description: first.description, inputSchema: first.inputSchema, uses: uses.flatMap(use => use.uses) };
  if (first.title !== null && uses.every(use => use.title === first.title)) tool.title = first.title;
  tool.annotations = { readOnlyHint: uses.every(use => use.annotations.readOnlyHint), untrustedContentHint: true,
    consequentialHint: uses.some(use => use.annotations.consequentialHint) };
  return tool;
}

const CANT_FILL = 'it requires a field that an agent can\'t fill.';

/** Nothing may be said about it, not even that it is there (§10.1, §10.2). */
const isPrivateField = el => isUnreadable(el) || isSecret(el);

/**
 * A form's fields that an agent may fill: [{ name, controls, schema, required }]. Or, when a required one can't be, why
 * not, which is '' when the reason may not be told. A field that the browser neither checks nor changes, being disabled or
 * read-only, is left out, and so is one that `set` refuses (aria-disabled, aria-readonly). Fields with a `form` attribute
 * count wherever they stand.
 */
function fieldsOf(form, byEl) {
  const byName = new Map();
  const blocking = [];
  for (const el of domOf(form.el).elements) {
    if (!isField(el) || !el.willValidate) continue;
    const name = domOf(el).getAttribute('name');
    const control = byEl.get(el); // none when it is hidden or not rendered
    if (!control || control.kind === 'file' || control.secret || isInert(el)) {
      if (el.required) blocking.push(el);
      continue;
    }
    if (!name || isDisabled(el) || isReadOnly(el, control.kind)) continue;
    if (!byName.has(name)) byName.set(name, new Set());
    byName.get(name).add(control);
  }
  // A radio button that can't be chosen is no matter while another of its group can, though the group is still required.
  const inGroup = el => isRadio(el) && byName.has(domOf(el).getAttribute('name'));
  const blocked = blocking.filter(el => !inGroup(el));
  if (blocked.length) return blocked.every(isPrivateField) ? '' : CANT_FILL;
  const fields = [];
  for (const [name, set] of byName) {
    const controls = [...set];
    const problem = groupProblem(controls);
    if (problem) return problem;
    const schema = propertyOf(controls);
    const required = blocking.some(el => domOf(el).getAttribute('name') === name) || controls.some(({ els }) => els.some(el => el.required));
    // Nothing to choose: its options are disabled, hidden or secret.
    if ((schema.items ?? schema).enum?.length === 0) {
      if (required) return '';
      continue;
    }
    fields.push({ name, controls, schema, required });
  }
  return fields;
}

/** Why fields that share a name can't be one property, or null. One value would tick every box that has it (§14.2). */
function groupProblem(controls) {
  if (controls.length < 2) return null;
  if (!controls.every(one => one.kind === 'toggle')) return 'fields that share a name must all be checkboxes.';
  const values = new Set(controls.map(one => one.el.value));
  return values.size < controls.length ? 'checkboxes that share a name must each have a value of their own.' : null;
}

/** §14.2. A group's description is its fieldset's or radiogroup's, never one button's. */
function propertyOf(controls) {
  const [{ el, kind, label }] = controls;
  const isGroup = controls.length > 1;
  let schema;
  if (isGroup) schema = { type: 'array', items: choiceSchema(controls.map(one => ({ value: one.el.value, label: one.label }))) };
  else if (kind === 'toggle') schema = { type: 'boolean' };
  else if (kind === 'choice') {
    const one = choiceSchema(optionsOf(controls[0]).filter(option => !option.disabled && !isSecretOption(option.el)));
    schema = !isRadio(el) && el.multiple ? { type: 'array', items: one } : one;
  } else if (el.type === 'number' || el.type === 'range') schema = { type: 'number', ...limitsOf(el) };
  else schema = { type: 'string', ...(el.maxLength >= 0 ? { maxLength: el.maxLength } : {}) };
  const box = isGroup ? groupBox(controls.map(one => one.el)) : isRadio(el) ? groupBox(controls[0].els) : el;
  const description = clean(`${isGroup ? (box && regionLabel(box)) || '' : label ?? ''} ${box ? namingAttribute(box, 'aria-description') : ''}`);
  return description ? { ...schema, description } : schema;
}

/** Option values, each once, and their labels as titles. A call is matched against the values (§14.2). */
function choiceSchema(options) {
  const titles = new Map();
  for (const { value, label } of options) if (!titles.has(value)) titles.set(value, label ? cut(label, LABEL_MAX) : null);
  const anyOf = [...titles].map(([value, title]) => title ? { const: value, title } : { const: value });
  return { type: 'string', enum: [...titles.keys()], ...(anyOf.length ? { anyOf } : {}) };
}

/** minimum and maximum, from attributes that are numbers. */
function limitsOf(el) {
  const limits = {};
  for (const [name, key] of [['min', 'minimum'], ['max', 'maximum']]) {
    const raw = el.getAttribute(name) ?? (el.type === 'range' ? { min: '0', max: '100' }[name] : '');
    if (raw.trim() !== '' && Number.isFinite(Number(raw))) limits[key] = Number(raw);
  }
  return limits;
}
