// 92-results: what a call returns (§11).

const LIST_MAX = 20;

/** Errors of §11.2 about a step that has a control. The message names it as the agent did. */
function stepError({ do: verb, control, number }, code, text, extra = {}) {
  const row = control.row?.name ? ` for ${quote(cut(control.row.name, ROW_MAX))}` : '';
  const name = control.label === null ? `the ${control.kind} without a label` : quote(control.label);
  const earlier = number > 1 ? ' The earlier steps took effect.' : '';
  return fail(code, `${text} This was: ${verb} ${name}${row}.${earlier}`, extra).error;
}

const isFieldKind = ({ kind }) => ['text', 'file', 'toggle', 'choice'].includes(kind);

/** How to find a form again after a swap: { el, ref, id }. */
function noteForm({ page }, form) {
  return form && { el: form, ref: refFor(page.controlOf(form)), id: form.getAttribute('id') };
}

function formNow(noted, page) {
  if (!noted) return null;
  if (noted.el.isConnected) return noted.el;
  const { control } = resolveRef(noted.ref, page);
  return control?.el ?? (noted.id ? document.getElementById(noted.id) : null);
}

/** The invalid fields in the form the step used, after any swap. */
function invalidFields(step) {
  const page = readPage();
  const form = formNow(step.form, page);
  const ours = control => isFieldKind(control)
    && (form ? formOf(control.el) === form : step.control.els.includes(control.el));
  return page.listed.filter(ours).map(control => ({ control, flags: flagsOf(control) }))
    .filter(({ flags }) => flags.invalid).slice(0, LIST_MAX)
    .map(({ control, flags }) => ({ ref: refFor(control), label: control.label, problem: flags.problem ?? null }));
}

/** The page as a call found it, to compare with at the end. Plain data, because the elements may be gone by then. */
function look() {
  const page = readPage();
  const controls = page.listed.map(control => {
    const { ref, ...short } = describeShort(control);
    return { print: control.print, short };
  });
  return { controls, messages: liveMessages() };
}

/** What is in `list` more often than in `other`, by key. */
function surplus(list, other, key) {
  const counts = new Map();
  for (const one of other) counts.set(key(one), (counts.get(key(one)) ?? 0) + 1);
  return list.filter(one => {
    const left = counts.get(key(one)) ?? 0;
    counts.set(key(one), left - 1);
    return left <= 0;
  });
}

function addList(out, name, list) {
  out[name] = list.slice(0, LIST_MAX);
  if (list.length > LIST_MAX) out[`${name}More`] = list.length - LIST_MAX;
}

/** The result of §11.1. `error` is null or an error with its step. */
function resultOf(call, { error = null, stopped = null }) {
  const page = readPage();
  const out = { ok: !error && !stopped, steps: call.results };
  if (error) out.error = error;
  if (stopped) out.stopped = stopped;
  if (call.stop?.navigating) out.navigating = call.stop.navigating;
  const before = call.before ?? { controls: [], messages: [] };
  const print = one => one.print;
  if (call.before) {
    addList(out, 'appeared', surplus(page.listed, before.controls, print).map(describeShort));
    addList(out, 'gone', surplus(before.controls, page.listed, print).map(({ short }) => short));
  } else Object.assign(out, { appeared: [], gone: [] });
  out.values = valuesIn(call, page);
  out.messages = call.before ? surplus(liveMessages(), before.messages, text => text) : [];
  out.url = pageUrl();
  return out;
}

/** Every listed field in the forms that the call touched, and the fields it set that are in none (§11.1). */
function valuesIn(call, page) {
  const forms = new Set(call.forms.map(noted => formNow(noted, page)).filter(Boolean));
  return page.listed.filter(control => isFieldKind(control)
    && (forms.has(formOf(control.el)) || (!formOf(control.el) && control.els.some(el => wasSetBy(call, el)))))
    .slice(0, Math.max(1, Math.floor(configured('limit'))))
    .map(control => ({ ref: refFor(control), label: control.label, value: valueOf(control) ?? null }));
}

/** The entry of a step that was dispatched. Only requests that were sent are listed. */
function stepEntry(step) {
  const { number, short, links: made, approvedBy, unchanged: isSame } = step;
  const out = { step: number, do: step.do, control: short,
    requests: made.filter(link => link.sent || link.ctx.response).map(describeLink) };
  if (approvedBy) out.approvedBy = approvedBy;
  if (isSame) out.unchanged = true;
  if (step.warnings?.length) out.warnings = step.warnings;
  return out;
}

// The events of §4.6. They tell; only before:step can stop anything.

/** Dispatch one. Gives false if it was cancelled, or if an extension's hook for it failed. */
function announce(el, name, detail) {
  try {
    return api.triggerHtmxEvent(el?.isConnected ? el : document, `htmx:handrail:${name}`, structuredClone(detail));
  } catch (error) {
    report(error);
    return false;
  }
}

const aboutStep = ({ call, number, do: verb, description }) =>
  ({ step: number, do: verb, control: description ?? null, via: call.via });

const announceStep = step => announce(step.control.el, 'before:step', aboutStep(step));

function announceStepEnd(step, error) {
  announce(step.control?.el, 'after:step', { ...aboutStep(step), ok: !error, code: error?.code ?? null });
}

const announceAct = ({ via }, { ok, steps }) => announce(document, 'after:act', { ok, steps, via });

function announceLate(link) {
  const { code } = link.result;
  announce(document, 'late', { request: describeLink(link), ok: code === null, code, via: link.step.call.via });
}
