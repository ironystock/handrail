// 12-text: cleaning, cutting and comparing text, and the one function that reads text from the page.

// Control characters other than whitespace, and the characters that change text direction (§5.3).
const UNSAFE = /[\u0000-\u0008\u000e-\u001f\u007f-\u009f؜‎‏‪-‮⁦-⁩]/g;

/** The same, with what else can't be seen. A person who is asked must see all there is (§10.3). */
const UNSEEN = new RegExp(`${UNSAFE.source}|[\\p{Cf}\\p{DI}]`, 'gu');
/** The longest name or searched text (§7.3). A long one would be compared with everything on the page. */
const INPUT_MAX = 1000;

const LABEL_MAX = 120;
const ROW_MAX = 80;
const PROBLEM_MAX = 200;
const MESSAGE_MAX = 500;

function clean(text) {
  return String(text ?? '').replace(UNSAFE, '').replace(/\s+/g, ' ').trim();
}

/** Cut at max characters, without splitting a surrogate pair. */
function cut(text, max) {
  if (text.length <= max) return text;
  return [...text.slice(0, max * 2)].slice(0, max).join('').trimEnd();
}

/** Page text inside an error message: quoted, cut, and unable to close its own quote (§11.2). */
function quote(text) {
  return `"${cut(clean(text), LABEL_MAX).replace(/"/g, "'")}"`;
}

/** The normal form of §6.2. */
function normalize(text) {
  return String(text).normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** A copy of what a caller gave, so that nothing changes between the check and the use. null if it can't be copied. */
function copyOf(input) {
  try {
    return structuredClone(input);
  } catch {
    return null;
  }
}

const isLong = text => typeof text === 'string' && text.length > INPUT_MAX;
/** A name or searched text that the client accepts. */
const isName = text => typeof text === 'string' && !isLong(text);
/** A plain object, as JSON gives. A Date, Map or RegExp has no own keys, so it would pass for {} (§7.3). */
const isObject = value => value !== null && typeof value === 'object'
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** Two texts match exactly (§6.2). */
const sameText = (a, b) => a.trim() === b.trim() || sameForm(textForm(a), textForm(b));

/** The same for many texts, each worked out once. */
const textForm = text => ({ exact: text.trim(), normal: normalize(text) });
const sameForm = (a, b) => a.exact === b.exact || (a.normal !== '' && a.normal === b.normal);

/** The last few searched words and their normal form. One search compares them with everything on the page (§7.2). */
const searched = new Map();

function searchForm(words) {
  if (!searched.has(words)) {
    if (searched.size >= 8) searched.clear();
    searched.set(words, normalize(words));
  }
  return searched.get(words);
}

/** The same, for two normal forms that aren't empty. */
const hasRun = (text, words) => ` ${text} `.includes(` ${words} `);

/** words is in text as a run of whole words, or they match exactly (§6.2). */
function hasWords(text, words) {
  const normal = searchForm(words);
  if (normal === '') return text.trim() === words.trim();
  return hasRun(normalize(text), normal);
}

// Elements whose content isn't text a person reads in place. Fields are here because their text is a value
// or a list of options, which has its own member and its own secrecy rules.
const NO_TEXT = 'input,textarea,select,datalist,script,style,template,noscript,iframe,object,canvas,audio,video';

/**
 * The text of root as a person would read it. Every label, row, section, problem and message comes from here, so
 * that the exclusions hold everywhere: nothing from hidden or secret regions or aria-hidden elements (§5.3).
 *
 * Text that isn't rendered is left out too. A root that isn't rendered itself gives '' with `visible`, and
 * otherwise its whole text, because aria-labelledby and <label> may point at something invisible.
 * `skip(el)` leaves out more elements.
 */
function readText(root, { visible = false, skip = null } = {}) {
  if (!root || isUnreadable(root)) return '';
  const rendered = hasBox(root);
  if (!rendered && visible) return '';
  const out = [];
  if (domOf(root).matches(NO_TEXT)) return '';
  readInto(out, root, !rendered, skip, rendered ? getComputedStyle(root) : null);
  return clean(out.join(''));
}

function readInto(out, el, everything, skip, style) {
  const shows = everything || style.visibility === 'visible';
  const closed = !everything && domOf(el).matches('details:not([open])');
  const summary = closed ? el.querySelector(':scope > summary') : null;
  for (const node of domOf(el).childNodes) {
    if (domOf(node).nodeType === Node.TEXT_NODE) {
      if (shows && !closed) out.push(node.data);
    } else if (domOf(node).nodeType === Node.ELEMENT_NODE && (!closed || node === summary)) {
      readElement(out, node, everything, skip);
    }
  }
}

function readElement(out, el, everything, skip) {
  if (domOf(el).matches(`${NO_TEXT},${unreadableSelector()}`) || everSecret.has(el) || isPrivateOwned(el) || skip?.(el)) {
    out.push(' ');
    return;
  }
  const style = getComputedStyle(el);
  if (!everything && (style.display === 'none' || style.contentVisibility === 'hidden')) return;
  const shows = everything || style.visibility === 'visible';
  const name = domOf(el).localName;
  if (name === 'br') out.push(' ');
  else if (name === 'img') out.push(' ', shows ? el.getAttribute('alt') ?? '' : '', ' ');
  else if (name === 'svg') {
    const title = el.querySelector(':scope > title');
    const text = el.getAttribute('aria-label') ?? (title && isUnreadable(title) ? '' : title?.textContent);
    out.push(' ', shows ? text ?? '' : '', ' ');
  } else {
    const inline = style.display === 'inline' || style.display === 'contents';
    if (!inline) out.push(' ');
    readInto(out, el, everything, skip, style);
    if (!inline) out.push(' ');
  }
}
