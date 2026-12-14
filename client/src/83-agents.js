// 83-agents: which fields an agent has set, for as long as the document lasts (§10.3 `setByAgent`).

const agentFields = new WeakSet();
/** Form and name as well, because a swap can replace the element. */
const agentNames = new Set();

function noteAgent({ els }) {
  for (const el of els) {
    agentFields.add(el);
    const key = fieldKey(el);
    if (key) agentNames.add(key);
  }
}

const isAgents = el => agentFields.has(el) || (agentNames.size > 0 && agentNames.has(fieldKey(el)));

/** A person has typed or chosen here themselves, or the value has been put back. */
function forgetAgent(el) {
  if (!(el instanceof Element) || !isAgents(el)) return;
  const key = fieldKey(el);
  agentNames.delete(key);
  const same = isRadio(el) && key ? [...document.querySelectorAll('input[type="radio" i]')].filter(one => fieldKey(one) === key) : [el];
  for (const one of same) agentFields.delete(one);
}

onStart(() => window.addEventListener('reset', event => {
  if (agentNames.size === 0) return;
  setTimeout(() => { // a listener may still cancel it
    if (!event.defaultPrevented) for (const el of domOf(event.target).elements ?? []) forgetAgent(el);
  });
}, true));
