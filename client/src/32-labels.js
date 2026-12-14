// 32-labels: what a control is called (§5.3). A subset of the accessible-name computation, not the whole of it.

/**
 * An attribute that names el. Inside a secret region it counts as the region's text. An element that carries the
 * mark itself keeps its name, because the author wrote both on it.
 */
function namingAttribute(el, name) {
  return markedBy(el.parentElement, 'secret') ? '' : clean(el.getAttribute(name));
}

function idList(el, attribute) {
  return (el.getAttribute(attribute) ?? '').split(/\s+/).filter(Boolean)
    .map(id => document.getElementById(id)).filter(Boolean);
}

function labelledBy(el) {
  return clean(idList(el, 'aria-labelledby').map(target =>
    (isUnreadable(target) ? '' : clean(target.getAttribute('aria-label'))) || readText(target)).join(' '));
}

function labelElements(el) {
  return clean([...(el.labels ?? [])].map(label => readText(label)).join(' '));
}

const legendOf = fieldset => readText(fieldset.querySelector(':scope > legend'));

/** The name of a <section>, <fieldset>, <dialog>, form or region. It never falls back to everything inside. */
function regionLabel(el) {
  return labelledBy(el) || namingAttribute(el, 'aria-label')
    || (el.localName === 'fieldset' ? legendOf(el) : '') || namingAttribute(el, 'title');
}

/** The element that names a radio group: the nearest fieldset or radiogroup around all its buttons. */
function groupBox(els) {
  let box = els[0].parentElement?.closest('fieldset,[role="radiogroup"]');
  while (box && !els.every(el => box.contains(el))) box = box.parentElement?.closest('fieldset,[role="radiogroup"]');
  return box ?? null;
}

function ownText(el) {
  switch (el.localName) {
    case 'details': return readText(el.querySelector(':scope > summary'));
    case 'input': {
      if (inputKind(el.type) !== 'button' || isUnreadable(el)) return '';
      if (el.type === 'image') return '';
      if (el.hasAttribute('value')) return clean(el.getAttribute('value'));
      return { submit: 'Submit', reset: 'Reset' }[el.type] ?? '';
    }
    case 'textarea': case 'select': return '';
    default: return readText(el);
  }
}

/** The label of one element: a control that isn't a radio group, or one radio button. */
function elementLabel(el) {
  if (el.localName === 'form' || el.localName === 'dialog') return regionLabel(el);
  return labelledBy(el)
    || namingAttribute(el, 'aria-label')
    || labelElements(el)
    || (el.localName === 'input' && el.type === 'image' ? namingAttribute(el, 'alt') : '')
    || ownText(el)
    || namingAttribute(el, 'title')
    || namingAttribute(el, 'placeholder')
    || (el.localName === 'input' && el.type === 'image' ? 'Submit' : '');
}

/** The whole label, uncut, or ''. A radio group is called what its box is called; its buttons are options. */
function labelOf(control) {
  if (!isRadio(control.el)) return elementLabel(control.el);
  const box = groupBox(control.els);
  return box ? regionLabel(box) : '';
}
