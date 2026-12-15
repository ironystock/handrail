// 83-agents: which fields an agent has set, for as long as the document lasts (§10.3 `setByAgent`).

const agents = makeFieldSet();

/**
 * A person has typed or chosen here themselves, or the value has been put back. The name stops counting only when no
 * other field has it: a field of another form without an id or action can't be told apart, and may be the agent's.
 */
function forgetAgent(el) {
  if (!(el instanceof Element) || !agents.has(el)) return;
  const key = fieldKey(el);
  const name = domOf(el).getAttribute('name');
  const same = key ? [...document.querySelectorAll(FIELDS)].filter(one => one.getAttribute('name') === name && fieldKey(one) === key) : [el];
  const own = isRadio(el) ? same.filter(one => isRadio(one) && formOf(one) === formOf(el)) : [el];
  for (const one of own) {
    agents.els.delete(one);
    agents.theirs.add(one);
  }
  if (same.every(one => own.includes(one))) agents.names.delete(key);
}

// Decided before anything can be set again. Only the browser's own event resets a form, and a listener can cancel that.
onStart(() => window.addEventListener('reset', event => {
  if (!event.isTrusted) return;
  lookLast(event, () => {
    if (!event.defaultPrevented) for (const el of domOf(event.target).elements) forgetAgent(el);
  });
}, true));
