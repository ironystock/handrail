// 14-marks: finding hx-handrail:* marks, in every spelling, always in the live DOM (§4.3, §10.1).

const spellingCache = new Map();

/** Every attribute name that means `hx-handrail:<mark>` under the current htmx config. */
function spellings(mark) {
  const { prefix, metaCharacter } = window.htmx.config;
  const key = `${mark} ${prefix} ${metaCharacter}`;
  let found = spellingCache.get(key);
  if (!found) {
    const name = `hx-handrail:${mark}`;
    const names = [];
    for (const base of prefix ? [name, name.replace('hx-', prefix)] : [name]) {
      for (const suffix of ['', ':inherited', ':append', ':inherited:append']) {
        names.push(base + suffix);
        // The colon still counts when a metaCharacter is set: a mark that silently does nothing is the worse error.
        if (metaCharacter) names.push((base + suffix).replace(/:/g, metaCharacter));
      }
    }
    found = { names, selector: names.map(n => `[${CSS.escape(n)}]`).join(',') };
    spellingCache.set(key, found);
  }
  return found;
}

/** el itself carries the mark. Its value doesn't matter (§4.3). */
function hasMark(el, mark) {
  return el.matches(spellings(mark).selector);
}

/** The nearest element, el or an ancestor, that carries the mark, or null. */
function markedBy(el, mark) {
  return el?.closest(spellings(mark).selector) ?? null;
}

/** The mark's value on el itself, or null. */
function markValue(el, mark) {
  for (const name of spellings(mark).names) {
    const value = el.getAttribute(name);
    if (value != null) return value;
  }
  return null;
}

/** The form that owns el, or null. A form's own properties can be shadowed by its fields' names, so forms are out. */
function formOf(el) {
  return el.localName !== 'form' && el.form instanceof HTMLFormElement ? el.form : null;
}

/** el, an ancestor, or its form owner is marked hidden (§10.1). */
function isHidden(el) {
  if (markedBy(el, 'hidden')) return true;
  const form = formOf(el);
  return form !== null && markedBy(form, 'hidden') !== null;
}

const ARIA_HIDDEN = '[aria-hidden="true" i]';

/** Matches elements whose text must never be read (§5.3). */
function unreadableSelector() {
  return `${spellings('hidden').selector},${spellings('secret').selector},${ARIA_HIDDEN}`;
}

/** el's text may not be read, because of itself or an ancestor. */
function isUnreadable(el) {
  return everSecret.has(el) || el.closest(unreadableSelector()) !== null;
}
