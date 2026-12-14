// 48-refs: refs and fingerprints (§5.5).

const REF = /^h[0-9]+-[a-z0-9]{4}$/;
const NONCE = [...crypto.getRandomValues(new Uint32Array(4))]
  .map(n => 'abcdefghijklmnopqrstuvwxyz0123456789'[n % 36]).join('');
const ENTRIES_MAX = 5000;

let lastNumber = 0;
/** ref -> { ref, el: WeakRef, print, twin }. `twin` means another control has been seen with the same print. */
const entries = new Map();
const entriesByPrint = new Map();
/** element -> its newest entry */
const entryOf = new WeakMap();

/** Everything in the fingerprint but the element. Internal: never put any of it in a result (§5.5). */
function printOf(control) {
  const { el, kind, fullLabel, row, request } = control;
  return JSON.stringify([
    kind, fullLabel, row?.name ?? '', row?.id ?? '', el.getAttribute('name') ?? '',
    request?.method ?? '', request?.url.href ?? '', el.getAttribute('href') ?? '',
    request?.live ? api.attributeValue(request.owner, 'hx-vals') ?? '' : '',
    // Two submit buttons can differ only in what they send.
    kind === 'button' ? el.getAttribute('value') ?? '' : ''
  ]);
}

/** Group every control by print, and note which refs have a twin now. */
function countPrints(page) {
  const prints = new Map();
  for (const control of page.all) {
    if (!prints.has(control.print)) prints.set(control.print, []);
    prints.get(control.print).push(control);
  }
  for (const [print, controls] of prints) {
    if (controls.length > 1) for (const entry of entriesByPrint.get(print) ?? []) entry.twin = true;
  }
  return prints;
}

const elementOf = entry => {
  const el = entry.el.deref();
  return el?.isConnected ? el : null;
};

/** Point an entry at the control its element was replaced by, if there is exactly one and never was a twin. */
function moveEntry(entry, page) {
  const matches = page.prints.get(entry.print) ?? [];
  if (entry.twin || matches.length !== 1) return null;
  const [control] = matches;
  entry.el = new WeakRef(control.el);
  entryOf.set(control.el, entry);
  return control;
}

/** The control's ref, issued now if it has none that still describes it. */
function refFor(control) {
  const { page, print } = control;
  const twins = page.prints.get(print)?.length ?? 1; // before the lookups: counting marks the twins
  for (const el of control.els) {
    const entry = entryOf.get(el);
    if (entry?.print === print) return entry.ref;
  }
  for (const entry of entriesByPrint.get(print) ?? []) {
    const at = elementOf(entry);
    if (at && control.els.includes(at)) entryOf.set(at, entry); // it is again what it was
    else if (at || moveEntry(entry, page) !== control) continue;
    return entry.ref;
  }
  const entry = { ref: `h${++lastNumber}-${NONCE}`, el: new WeakRef(control.el), print, twin: twins > 1 };
  entries.set(entry.ref, entry);
  if (!entriesByPrint.has(print)) entriesByPrint.set(print, new Set());
  entriesByPrint.get(print).add(entry);
  entryOf.set(control.el, entry);
  if (entries.size > ENTRIES_MAX) forgetOldEntries();
  return entry.ref;
}

/** Forget the older half of the refs whose element has left. Using one then fails as gone, which is still true. */
function forgetOldEntries() {
  const left = [...entries.values()].filter(entry => !elementOf(entry));
  for (const entry of left.slice(0, Math.ceil(left.length / 2))) {
    entries.delete(entry.ref);
    const same = entriesByPrint.get(entry.print);
    same.delete(entry);
    if (same.size === 0) entriesByPrint.delete(entry.print);
  }
}

/**
 * The control a ref names now: { control } or { error }. A control that is hidden or no longer shown is gone, like
 * one that was never there, before anything is said about what it became.
 */
function resolveRef(ref, page) {
  const entry = entries.get(ref);
  const gone = () => fail('gone', `${quote(ref)} is not on this page any more. Look at the page again.`);
  if (!entry) return gone();
  page.prints; // marks the twins, before entry.twin is read
  const el = elementOf(entry);
  const control = el ? page.all.find(({ els }) => els.includes(el)) : moveEntry(entry, page);
  if (!control) return gone();
  if (control.behind) return blockedByModal(page);
  if (control.print !== entry.print) {
    return fail('changed', `${quote(ref)} is now ${nameOf(control)}. Read its description, then decide again.`,
      { control: describe(control) });
  }
  return { control };
}
