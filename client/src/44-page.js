// 44-page: one look at the whole page. The registry is the result (§5).

/**
 * A page is good for one synchronous piece of work. Marks and visibility are read as it is made and as its controls
 * are asked, so never keep one, or a control from it, across an await: keep a ref and look again (§4.3).
 *
 * - all: every control that is listed, or would be but for a modal dialog
 * - listed: those an agent may see now
 * - modal: null, or { el, hidden } (24-visible.js)
 */
function readPage() {
  noteSecrets(document);
  const page = makePage(findModal());
  page.all = collect(page);
  page.listed = page.all.filter(control => !control.behind);
  return page;
}

/** A page whose controls haven't been collected: enough to look at one element with controlOf. */
function makePage(modal = null) {
  const page = { rows: new Map(), hiddenIn: new Map(), modal, all: [], listed: [] };
  lazy(page, 'headings', () => [...document.querySelectorAll(HEADING)]);
  lazy(page, 'defaults', readDefaultButtons);
  lazy(page, 'far', farHearers);
  lazy(page, 'prints', countPrints);
  page.defaultButton = form => page.defaults.get(form) ?? null;
  page.controlOf = el => page.all.find(control => control.els.includes(el))
    ?? makeControl(page, kindOf(el) ?? (isLink(el) ? 'link' : 'element'), el);
  return page;
}

/**
 * A control: { kind, el, els, page, verbs, behind } and, worked out when asked for, label (cut, or null), fullLabel,
 * row (36-rows.js, or null), section, acted (30-activates.js, or null), request (20-htmx.js), secret and print
 * (48-refs.js).
 * `els` has one element, except for a radio group, where it holds the buttons that are listed and `el` is the first.
 */
function makeControl(page, kind, el) {
  const control = { page, kind, el, els: [el], verbs: verbsOf(kind) };
  control.behind = page.modal !== null && (page.modal.hidden || !page.modal.el.contains(el));
  lazy(control, 'fullLabel', labelOf);
  lazy(control, 'label', ({ fullLabel }) => cut(fullLabel, LABEL_MAX) || null);
  lazy(control, 'row', rowOf);
  lazy(control, 'section', sectionOf);
  lazy(control, 'acted', actedOn);
  lazy(control, 'request', requestOf);
  lazy(control, 'secret', ({ els }) => els.some(isSecret));
  lazy(control, 'print', printOf);
  return control;
}

function collect(page) {
  const controls = [];
  const groups = new Map();
  for (const el of document.querySelectorAll(candidateSelector())) {
    const kind = kindOf(el);
    if (!kind || isHidden(el) || !isShown(el)) continue;
    const group = isRadio(el) ? radioGroup(groups, el) : null;
    if (group?.control) {
      group.control.els.push(el);
      continue;
    }
    const control = makeControl(page, kind, el);
    if (group) group.control = control;
    controls.push(control);
  }
  return controls;
}

/** Radio buttons with one name and form owner are one control. Without a name, each stands alone. */
function radioGroup(groups, el) {
  const name = el.getAttribute('name');
  if (!name) return null;
  const form = formOf(el);
  if (!groups.has(form)) groups.set(form, new Map());
  const named = groups.get(form);
  if (!named.has(name)) named.set(name, { control: null });
  return named.get(name);
}

/** Each form's default button: its first submit button in tree order (§8.5), listed or not. */
function readDefaultButtons() {
  const defaults = new Map();
  for (const el of document.querySelectorAll('button,input')) {
    if (!isSubmitButton(el)) continue;
    const form = formOf(el);
    if (form && !defaults.has(form)) defaults.set(form, el);
  }
  return defaults;
}
