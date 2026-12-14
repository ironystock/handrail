// 16-secrets: which controls are secret, and remembering that they were (§10.2).

const SECRET = '[secret]';
const FIELDS = 'input,select,textarea';
const SECRET_TOKEN = /^(current-password|new-password|one-time-code|cc-.+)$/;

/** Elements that have been secret. They stay so while they are in the document. */
const everSecret = new WeakSet();
/** Form and name of every field that has been secret, for a field that a swap replaces. */
const secretNames = new Set();

const hasSecretToken = autocomplete =>
  (autocomplete ?? '').toLowerCase().split(/\s+/).some(token => SECRET_TOKEN.test(token));

/** A key for "the same name in the same form": the form by its id, else by the URL it goes to. */
function fieldKey(el) {
  const name = domOf(el).getAttribute('name');
  if (!name || !domOf(el).matches(FIELDS)) return null;
  const form = formOf(el);
  if (!form) return JSON.stringify(['', name]);
  const id = domOf(form).getAttribute('id');
  if (id) return JSON.stringify([`#${id}`, name]);
  const action = api.determineMethodAndAction(domOf(form), {}).action ?? domOf(form).getAttribute('action') ?? '';
  return JSON.stringify([toUrl(action)?.href ?? action, name]);
}

function rememberSecret(el) {
  everSecret.add(el);
  const key = fieldKey(el);
  if (key) secretNames.add(key);
}

/** el is secret now, or has been. Looking also remembers. */
function isSecret(el) {
  if (everSecret.has(el)) return true;
  const form = formOf(el);
  const secret = markedBy(el, 'secret') !== null
    || (form !== null && markedBy(form, 'secret') !== null)
    || (domOf(el).matches(FIELDS) && (el.type === 'password' || hasSecretToken(el.getAttribute('autocomplete'))))
    || (secretNames.size > 0 && secretNames.has(fieldKey(el)));
  if (secret) rememberSecret(el);
  return secret;
}

/** Note every secret control under root. */
function noteSecrets(root) {
  flushTypeChanges();
  const within = domOf(root);
  if (within.matches?.(FIELDS)) isSecret(root);
  for (const el of within.querySelectorAll(FIELDS)) isSecret(el);
  for (const region of within.querySelectorAll(spellings('secret').selector)) {
    if (domOf(region).matches(candidateSelector())) isSecret(region);
    for (const el of domOf(region).querySelectorAll(candidateSelector())) isSecret(el);
  }
}

// A page script can add a password field without htmx and later turn it into text, between two looks. Its old type
// is then only in the mutation record, so the client listens for that as well as scanning.
let typeChanges = null;

function rememberOldTypes(records) {
  for (const { target, attributeName, oldValue } of records) {
    if (!target.matches(FIELDS)) continue;
    if (attributeName === 'type' ? oldValue?.toLowerCase() === 'password' : hasSecretToken(oldValue)) {
      rememberSecret(target);
    }
  }
}

function flushTypeChanges() {
  if (typeChanges) rememberOldTypes(typeChanges.takeRecords());
}

onStart(() => {
  typeChanges = new MutationObserver(rememberOldTypes);
  typeChanges.observe(document, {
    subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['type', 'autocomplete']
  });
  noteSecrets(document);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => noteSecrets(document), { once: true });
  }
});

onHook('htmx_after_process', root => {
  if (root instanceof Element) noteSecrets(root);
});
