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

/** Gives a form's own members. A field called `matches` hides form.matches, so that a script gets the field. */
const PAST_FIELDS = {
  get(form, name) {
    const member = Reflect.get(HTMLFormElement.prototype, name, form);
    return typeof member === 'function' ? member.bind(form) : member;
  }
};

/** el, only to read a DOM member from, wherever el can be a form. It isn't the same object. */
const domOf = el => el instanceof HTMLFormElement ? new Proxy(el, PAST_FIELDS) : el;

/** The nearest ancestor that matches, or null. */
const around = (el, selector) => domOf(domOf(el).parentElement)?.closest(selector) ?? null;

/** el itself carries the mark. Its value doesn't matter (§4.3). */
function hasMark(el, mark) {
  return domOf(el).matches(spellings(mark).selector);
}

/** The nearest element, el or an ancestor, that carries the mark, or null. */
function markedBy(el, mark) {
  return domOf(el)?.closest(spellings(mark).selector) ?? null;
}

/** The mark's value on el itself, or null. */
function markValue(el, mark) {
  for (const name of spellings(mark).names) {
    const value = domOf(el).getAttribute(name);
    if (value != null) return value;
  }
  return null;
}

/** The form that owns el, or null. */
function formOf(el) {
  return !(el instanceof HTMLFormElement) && el.form instanceof HTMLFormElement ? el.form : null;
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

/**
 * el's form owner carries the mark, so el is the form's wherever it stands. Not for a label: its `form` is that of
 * the field it names.
 */
function isOwnedBy(el, mark) {
  const form = domOf(el).localName === 'label' ? null : formOf(el);
  return form !== null && markedBy(form, mark) !== null;
}

/** What el says belongs to a hidden or secret form, though el stands outside it (§10.1, §10.2). */
const isPrivateOwned = el => isOwnedBy(el, 'hidden') || isOwnedBy(el, 'secret');

/** el's text may not be read, because of itself, an ancestor or its form owner. */
function isUnreadable(el) {
  return everSecret.has(el) || domOf(el).closest(unreadableSelector()) !== null || isPrivateOwned(el);
}
