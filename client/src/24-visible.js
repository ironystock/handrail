// 24-visible: rendered, inert, and which modal dialog is in the way (§5.2).

function isRendered(el) {
  return domOf(el).checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true });
}

/** Like isRendered, but for text: display: contents has no box of its own, and its text still shows. */
function hasBox(el) {
  let at = el;
  while (domOf(at).parentElement && getComputedStyle(at).display === 'contents') at = domOf(at).parentElement;
  return isRendered(at);
}

/** Rendered, and not hidden from assistive technology. */
function isShown(el) {
  return isRendered(el) && domOf(el).closest(ARIA_HIDDEN) === null;
}

/** Inert by attribute or by CSS. A modal dialog escapes the inertness of what it stands in. */
function isInert(el) {
  for (let at = domOf(el); at; at = domOf(at.parentElement)) {
    if (at.hasAttribute('inert')) return true;
    if (at.matches('dialog:modal')) break;
  }
  return getComputedStyle(el).interactivity === 'inert';
}

/**
 * The modal dialog that blocks the page: null, or { el, hidden }. `:modal` is the only sign of one, because
 * showModal() sets no inert attribute. `hidden` means that nothing may be said about it.
 */
function findModal() {
  const open = [...document.querySelectorAll('dialog:modal')];
  if (open.length === 0) return null;
  // A hidden dialog is usually the one asking the person. If there is one, stay out, wherever it is in the stack.
  const hidden = open.find(el => isHidden(el) || !isShown(el));
  if (hidden) return { el: hidden, hidden: true };
  return { el: open.length === 1 ? open[0] : topmost(open), hidden: false };
}

/**
 * Of several modal dialogs, the one on top. The browser doesn't say, but everything outside the top one is inert and
 * so can't be hit, and its backdrop covers the viewport. Without an answer, the last one in the document.
 */
function topmost(dialogs) {
  for (const [x, y] of [[1, 1], [innerWidth / 2, innerHeight / 2], [innerWidth - 2, innerHeight - 2]]) {
    const hit = document.elementFromPoint(x, y)?.closest('dialog:modal');
    if (hit) return hit;
  }
  return dialogs[dialogs.length - 1];
}
