// 56-resolve: from the name in a step to one control (§6). The act side starts here.

const CANDIDATES_MAX = 20;
const NEAR_MAX = 10;
const PLACES_MAX = 10;

/** A failure as §11.2 shapes it. Nothing has been dispatched yet, so the outcome is always not-done. */
function fail(code, message, extra = {}) {
  return { error: { code, message, outcome: 'not-done', ...extra } };
}

/** A control in a sentence: "Remove" in "Sam Example". */
function nameOf(control) {
  const name = control.label === null ? `a ${control.kind} without a label` : quote(control.label);
  return control.row?.name ? `${name} in ${quote(cut(control.row.name, ROW_MAX))}` : name;
}

const labelMatches = (control, label, test) =>
  control.label !== null && (test(control.label, label) || test(control.fullLabel, label));

/** A near match could be taken for these, so they also try words (§6.2 step 3). */
const isLoose = ({ do: verb, value, state }) => ['set', 'open', 'close'].includes(verb)
  || (verb === 'expect' && (value !== undefined || !['present', 'absent', undefined].includes(state)));

/** A file field counts for set, so that set can say a person must choose the file (§8.2). */
function supports(control, verb) {
  if (verb === 'expect') return true;
  if (verb === 'set' && control.kind === 'file') return true;
  return control.verbs.includes(verb) || (verb === 'submit' && isDefaultButton(control));
}

function isDefaultButton({ kind, el, page }) {
  return kind === 'button' && isSubmitButton(el) && page.defaultButton(formOf(el)) === el;
}

const formControlOf = control => control.kind === 'form' ? control : control.page.controlOf(formOf(control.el));

/** The controls among these that the step names: exactly, or failing that by words if the verb allows. */
function match(controls, step) {
  const { label, row, section, kind } = step;
  const fits = controls.filter(control =>
    (kind == null || control.kind === kind) && (section == null || hasWords(control.section, section)));
  const named = test => fits.filter(control =>
    labelMatches(control, label, test) && (row == null || rowMatches(control.row, row, test)));
  const exact = named(sameText);
  return exact.length === 0 && isLoose(step) ? named(hasWords) : exact;
}

/**
 * Resolve a step's name. Returns { control }, for submit { control: the form, submitter: its default button or null },
 * or { error }, with the code, message, outcome and lists of §6.2 and §11.2. It checks the naming fields and the
 * verb's fit. It doesn't check whether the control can be used now (see whyUnusable) or any value.
 */
function resolveStep(step, page = readPage()) {
  const { do: verb, ref, label } = step;
  const names = ['label', 'row', 'section', 'kind'].filter(key => step[key] != null);
  if ([...names, ...(ref == null ? [] : ['ref'])].some(key => typeof step[key] !== 'string')) {
    return fail('bad-call', 'ref, label, row, section and kind must be strings.');
  }
  if (ref != null) {
    if (names.length) return fail('bad-call', `Give either ref or ${names.join(', ')}, not both.`);
    if (!REF.test(ref)) return fail('bad-call', `${quote(ref)} is not a ref. Use label to name a control by its text.`);
    const found = resolveRef(ref, page);
    return found.error ? found : finish(found.control, verb);
  }
  if (label == null) return fail('bad-call', 'Name the control with ref or label.');
  if (REF.test(label.trim())) {
    return fail('not-found', `${quote(label)} looks like a ref, not a label. Give it as ref.`, { near: [], closed: [] });
  }

  const usable = controls => onePerForm(match(controls.filter(control => supports(control, verb)), step), verb);
  const found = usable(page.listed);
  if (found.length === 1) return finish(found[0], verb);
  if (found.length > 1) return ambiguous(found, step);
  if (usable(page.all).length > 0) return blockedByModal(page);
  const misfits = match(page.listed, { ...step, do: 'press' });
  if (misfits.length === 1) return unsupported(misfits[0], verb);
  if (misfits.length > 1) return ambiguous(misfits, step);
  return notFound(step, page);
}

/** For submit, a form and its own default button are one control (§6.2 step 1). */
function onePerForm(controls, verb) {
  if (verb !== 'submit') return controls;
  const forms = new Map();
  for (const control of controls) {
    const form = control.kind === 'form' ? control.el : formOf(control.el);
    if (!forms.has(form)) forms.set(form, control);
  }
  return [...forms.values()];
}

function finish(control, verb) {
  if (!supports(control, verb)) return unsupported(control, verb);
  if (verb !== 'submit') return { control };
  const form = formControlOf(control);
  if (hasHiddenSubmitter(form)) {
    return fail('unsupported', `${nameOf(form)} can't submit. An agent can do nothing with it.`, { control: describe(form) });
  }
  const button = form.page.defaultButton(form.el);
  return { control: form, submitter: button ? form.page.controlOf(button) : null };
}

function unsupported(control, verb) {
  const can = control.verbs.length ? `It accepts: ${control.verbs.join(', ')}.` : 'An agent can do nothing with it.';
  return fail('unsupported', `${nameOf(control)} is a ${control.kind} and can't ${verb}. ${can}`,
    { control: describe(control) });
}

function ambiguous(controls, { label }) {
  return fail('ambiguous', `${controls.length} controls match ${quote(label)}. Add row or section, or use a ref.`,
    { count: controls.length, candidates: controls.slice(0, CANDIDATES_MAX).map(describeShort) });
}

/** The page is behind a modal dialog. A hidden one isn't named (§5.2). */
function blockedByModal({ modal, controlOf }) {
  if (modal.hidden) {
    return fail('unreachable', 'Something on the page is in the way, and an agent can do nothing about it. Ask the person.');
  }
  const dialog = controlOf(modal.el);
  return fail('unreachable', `The dialog ${nameOf(dialog)} is open in front of that control. Deal with it first.`,
    { dialog: describeShort(dialog) });
}

/**
 * Nothing matches. `near` has what comes closest, matches by words first, then by how many words they share. `closed`
 * has the closed <details> and unselected tabs that might hold it. Hidden controls are in neither, and nothing here
 * says that one exists (§10.1).
 */
function notFound(step, page) {
  const { label } = step;
  const wanted = new Set(normalize(label).split(' ').filter(Boolean));
  const near = page.listed.map(control => {
    if (control.label === null) return { control, rank: 0 };
    const byWords = hasWords(control.label, label) || hasWords(label, control.label);
    const shared = new Set(normalize(control.label).split(' ').filter(word => wanted.has(word)));
    return { control, rank: (byWords ? 1000 : 0) + shared.size };
  }).filter(({ rank }) => rank > 0).sort((a, b) => b.rank - a.rank).slice(0, NEAR_MAX);
  const closed = page.listed.filter(({ kind, el }) =>
    (kind === 'details' && !el.open) || (domOf(el).matches('[role="tab" i]') && !isTrue(el, 'aria-selected')));
  const hint = near.length ? 'Use the ref of a near match, or query the page.' : 'Query the page for what is there.';
  const place = ['row', 'section'].filter(key => step[key] != null);
  const found = place.length && match(page.listed, { ...step, row: null, section: null }).length
    ? `${quote(label)} matches, but not in that ${place.join(' and ')}.` : `No control matches ${quote(label)}.`;
  return fail('not-found', `${found} ${hint}`, {
    near: near.map(({ control }) => describeShort(control)),
    closed: closed.slice(0, PLACES_MAX).map(describeShort)
  });
}

/** Why a resolved control can't be used now, as an { error }, or null (§10.5 step 3, §5.2, §8). */
function whyUnusable(control) {
  if (control.behind) return blockedByModal(control.page);
  if (control.els.every(isInert)) {
    return fail('unreachable', `${nameOf(control)} is in a part of the page that is switched off.`);
  }
  if (control.els.every(isDisabled)) {
    return fail('disabled', `${nameOf(control)} is disabled. Look for what enables it.`, { control: describe(control) });
  }
  return null;
}
