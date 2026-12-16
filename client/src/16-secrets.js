// 16-secrets: which controls are secret, and remembering that they were (§10.2).

const SECRET = '[secret]';
const FIELDS = 'input,select,textarea';
const SECRET_TOKEN = /^(current-password|new-password|one-time-code|cc-.+)$/;

/**
 * Remembers fields, by form and name as well as by element, because a swap can replace the element. `theirs` holds
 * fields that the name no longer counts for.
 */
function makeFieldSet() {
  const els = new WeakSet();
  const names = new Set();
  const theirs = new WeakSet();
  return {
    els, names, theirs,
    has: el => els.has(el) || (names.size > 0 && !theirs.has(el) && names.has(fieldKey(el))),
    add(el) {
      els.add(el);
      theirs.delete(el);
      const key = fieldKey(el);
      if (key) names.add(key);
    }
  };
}

/** What has been secret. It stays so while the document lasts, so nothing is ever taken out. */
const secrets = makeFieldSet();
/** The elements alone. */
const everSecret = secrets.els;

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

/** el is secret now, or has been. Looking also remembers. */
function isSecret(el) {
  if (everSecret.has(el)) return true;
  const form = formOf(el);
  const secret = markedBy(el, 'secret') !== null
    || (form !== null && markedBy(form, 'secret') !== null)
    || (domOf(el).matches(FIELDS) && (el.type === 'password' || hasSecretToken(el.getAttribute('autocomplete'))))
    || secrets.has(el);
  if (secret) secrets.add(el);
  return secret;
}

/** Note every secret control under root. */
function noteSecrets(root) {
  flushTypeChanges();
  const within = domOf(root);
  if (within.matches?.(FIELDS)) isSecret(root);
  for (const el of within.querySelectorAll(FIELDS)) isSecret(el);
  for (const region of within.querySelectorAll(spellings('secret').selector)) {
    const selector = `${candidateSelector()},option`;
    if (domOf(region).matches(selector)) isSecret(region);
    for (const el of domOf(region).querySelectorAll(selector)) isSecret(el);
  }
}

// A page script can add a password field without htmx and later turn it into text, between two looks. Its old type
// is then only in the mutation record, so the client listens for that as well as scanning.
let typeChanges = null;

function rememberOldTypes(records) {
  for (const { target, attributeName, oldValue } of records) {
    if (!target.matches(FIELDS)) continue;
    if (attributeName === 'type' ? oldValue?.toLowerCase() === 'password' : hasSecretToken(oldValue)) {
      secrets.add(target);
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
