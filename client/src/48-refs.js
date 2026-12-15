// 48-refs: refs and fingerprints (§5.5).

const REF = /^h[0-9]+-[a-z0-9]{4}$/;
const NONCE = [...crypto.getRandomValues(new Uint32Array(4))]
  .map(n => 'abcdefghijklmnopqrstuvwxyz0123456789'[n % 36]).join('');
const ENTRIES_MAX = 5000;

/** How many refs there may be before the next look for some to forget. */
let forgetAt = ENTRIES_MAX;
let lastNumber = 0;
/** ref -> { ref, el: WeakRef, print, twin }. `twin` means another control has been seen with the same print since. */
const entries = new Map();
const entriesByPrint = new Map();
/** element -> its newest entry */
const entryOf = new WeakMap();

/** Everything in the fingerprint but the element. Internal: never put any of it in a result (§5.5). */
function printOf(control) {
  const { el, kind, fullLabel, row, request } = control;
  return JSON.stringify([
    kind, fullLabel, row?.name ?? '', row?.id ?? '', domOf(el).getAttribute('name') ?? '',
    request?.method ?? '', request?.url.href ?? '', domOf(el).getAttribute('href') ?? '',
    request?.live ? api.attributeValue(request.owner, 'hx-vals') ?? '' : '',
    // Two submit buttons can differ only in what they send.
    kind === 'button' ? el.getAttribute('value') ?? '' : '',
    row && hiddenInputs(control)
  ]);
}

/** What the control's form would send from hidden inputs, but for those in other rows. It can be all that tells rows apart. */
function hiddenInputs({ el, page }) {
  const form = formOf(el) ?? domOf(el).closest('form');
  if (!form) return null;
  if (!page.hiddenIn.has(form)) {
    page.hiddenIn.set(form, [...domOf(form).elements].filter(one => one.type === 'hidden' && one.name && !one.matches(':disabled'))
      .map(one => ({ row: one.closest(ROW), sent: [one.name, one.value] })));
  }
  return page.hiddenIn.get(form).filter(one => !one.row || one.row.contains(el)).map(({ sent }) => sent);
}

/**
 * Group every control by print. A ref whose element has left moves to the only control with its print, unless there has
 * been another one since the ref was issued, at the same time or after it.
 */
function countPrints(page) {
  const prints = new Map();
  for (const control of page.all) {
    if (!prints.has(control.print)) prints.set(control.print, []);
    prints.get(control.print).push(control);
  }
  for (const [print, controls] of prints) {
    const [{ el, els }] = controls;
    for (const entry of entriesByPrint.get(print) ?? []) {
      const at = elementOf(entry);
      // A twin's ref can never move, and an element that has been collected can't come back.
      if (!at && entry.twin && !entry.el.deref()) {
        forget(entry);
        continue;
      }
      if (controls.length > 1 || (at && !els.includes(at))) entry.twin = true;
      if (!at && !entry.twin) entry.el = new WeakRef(el);
    }
  }
  return prints;
}

const elementOf = entry => {
  const el = entry.el.deref();
  return domOf(el)?.isConnected ? el : null;
};

/** The control's ref, issued now if it has none that still describes it. */
function refFor(control) {
  const { page, print } = control;
  const twins = page.prints.get(print)?.length ?? 1; // before the lookups: counting moves refs
  for (const el of control.els) {
    const entry = entryOf.get(el);
    if (entry?.print === print) return entry.ref;
  }
  for (const entry of entriesByPrint.get(print) ?? []) {
    const at = elementOf(entry);
    if (!at || !control.els.includes(at)) continue;
    entryOf.set(at, entry); // it has moved here, or is again what it was
    return entry.ref;
  }
  const entry = { ref: `h${++lastNumber}-${NONCE}`, el: new WeakRef(control.el), print, twin: twins > 1 };
  entries.set(entry.ref, entry);
  if (!entriesByPrint.has(print)) entriesByPrint.set(print, new Set());
  entriesByPrint.get(print).add(entry);
  entryOf.set(control.el, entry);
  if (entries.size > forgetAt) forgetEntries(page);
  return entry.ref;
}

/**
 * Go down to half the limit by forgetting refs that match nothing on the page: first those whose element has a newer
 * one, then those whose element has left. Using one then fails as gone. If that isn't enough, the limit gives way.
 */
function forgetEntries({ prints }) {
  const unmatched = [...entries.values()].filter(({ print }) => !prints.has(print)).map(entry => [entry, elementOf(entry)]);
  const old = [...unmatched.filter(([entry, el]) => el && entryOf.get(el) !== entry), ...unmatched.filter(([, el]) => !el)];
  for (const [entry] of old.slice(0, entries.size - ENTRIES_MAX / 2)) forget(entry);
  forgetAt = Math.max(ENTRIES_MAX, entries.size + ENTRIES_MAX / 2);
}

function forget(entry) {
  entries.delete(entry.ref);
  const same = entriesByPrint.get(entry.print);
  same.delete(entry);
  if (same.size === 0) entriesByPrint.delete(entry.print);
}

/**
 * The control a ref names now: { control } or { error }. A control that is hidden or no longer shown is gone, like
 * one that was never there, before anything is said about what it became.
 */
function resolveRef(ref, page) {
  const entry = entries.get(ref);
  const gone = () => fail('gone', `${quote(ref)} is not on this page any more. Look at the page again.`);
  if (!entry) return gone();
  page.prints; // counting moves the ref
  const el = elementOf(entry);
  const control = page.all.find(({ els }) => els.includes(el));
  if (!control) return gone();
  if (control.behind) return blockedByModal(page);
  if (control.print !== entry.print) {
    return fail('changed', `${quote(ref)} is now ${nameOf(control)}. Read its description, then decide again.`,
      { control: describe(control) });
  }
  return { control };
}
