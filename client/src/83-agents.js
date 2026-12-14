// 83-agents: which fields an agent has set, for as long as the document lasts (§10.3 `setByAgent`).

const agents = makeFieldSet();

/** A person has typed or chosen here themselves, or the value has been put back. */
function forgetAgent(el) {
  if (!(el instanceof Element) || !agents.has(el)) return;
  const key = fieldKey(el);
  agents.names.delete(key);
  const same = isRadio(el) && key ? [...document.querySelectorAll('input[type="radio" i]')].filter(one => fieldKey(one) === key) : [el];
  for (const one of same) agents.els.delete(one);
}

onStart(() => window.addEventListener('reset', event => {
  if (agents.names.size === 0) return;
  setTimeout(() => { // a listener may still cancel it
    if (!event.defaultPrevented) for (const el of domOf(event.target).elements ?? []) forgetAgent(el);
  });
}, true));
