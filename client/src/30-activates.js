// 30-activates: what a click on an element really operates (§8.1). A prediction from the markup, for a better question.
// 77-guard.js judges the real events.

const isLink = el => (el.localName === 'a' || el.localName === 'area') && el.hasAttribute('href');

/**
 * The element that the browser's own action for a click at `el` belongs to, which may be el: the nearest link, submit or
 * reset button, or <details>, or the control of a label. Without one it is the button around el, else null.
 */
function activatedBy(el) {
  let button = null;
  for (let at = el; at; at = domOf(at).parentElement) {
    if (isLink(at)) return at;
    if (at.localName === 'input' || at.localName === 'select' || at.localName === 'textarea') return at;
    if (at.localName === 'button') {
      if (at.disabled || (at.type !== 'button' && formOf(at))) return at;
      button ??= at;
    }
    // A click on a button inside a label doesn't count as one on the label.
    if (at.localName === 'label' && !button && at.control) return at.control;
    if (at.localName === 'summary' && at.parentElement?.localName === 'details') return at.parentElement;
  }
  return button;
}

/** For a control that is pressed: the control its click activates instead of itself, or null. */
function actedOn({ el, page, verbs }) {
  if (!verbs.includes('press')) return null;
  const at = activatedBy(el);
  return at && at !== el ? page.controlOf(at) : null;
}

/** An element that sends over a WebSocket when it hears such an event (hx-ws). Nothing can hold that. */
const sendsMessage = (el, test) => el._htmx?.ws?.sendInitialized === true
  && el._htmx.triggerSpecs.some(spec => test(spec.name.replace(/\[.*$/, '')) && reaches(spec, el));
