// 72-covers: whether a request or a direct action has a confirm, and what it says (§10.3 "What has a confirm").

/** The mark that covers a request or a native action of owner's, whatever it follows from. The nearest one wins. */
const markOf = (owner, submitter = null) => [submitter, owner].find(el => el && hasMark(el, 'confirm'))
  ?? coveringForm(owner) ?? (submitter && nearestMarkedContainer(submitter)) ?? nearestMarkedContainer(owner);

/**
 * The control is a link in a marked form, and following it only opens a page or fragment, as "Cancel" does. The form's
 * mark then has no say in it (§10.3). It has where anything shows that the link acts as a button, sends something or runs
 * code. What only a script knows is left to the guard and to coverOf().
 */
function onlyOpens(control) {
  const { el, page } = control;
  if (!isLink(el) || coveringForm(el) === null) return false;
  if (!/^https?:$/.test(toUrl(el.getAttribute('href'))?.protocol)) return false;
  if (!/^(link)?$/i.test((el.getAttribute('role') ?? '').trim())) return false;
  if (el.onclick || el.matches(`[download],[ping],${requestSelector()}`)) return false;
  // Following it would be a way round the button.
  if ([...el.querySelectorAll(candidateSelector())].some(kindOf)) return false;
  // Headers count only where the link has them itself. Those from around it are mostly a token that every request sends.
  if (writtenOn(el, 'hx-headers').some(({ at }) => at === el)) return false;
  const boosted = el._htmx?.boosted;
  const isOwn = name => writtenOn(el, name).some(({ at }) => at === el);
  if (boosted && (htmxRequest(el)?.method !== 'GET' || api.attributeValue(el, 'hx-vals') || api.attributeValue(el, 'hx-include')
    || changesRequest(boosted, isOwn('hx-boost')) || writtenOn(el, 'hx-config').some(({ value, at }) => changesRequest(value, at === el))
    || !swapsAsAPage(el, boosted))) return false;
  // What htmx does on the click, wherever it listens: requests, messages and hx-on code. Only one boost may be among it.
  const heard = hearersOf([['click', el]], page.far).flatMap(at =>
    (at._htmx.triggerSpecs ?? []).filter(spec => hears(spec, at, 'click', el)));
  return heard.length === 0 || (Boolean(boosted) && heard.length === 1 && requestSpecs(el).includes(heard[0]));
}

/**
 * A boosted link's answer goes where opening a page puts it, or nowhere: there is no hx-target, and the swap is htmx's
 * default or none, by hx-swap and by the boost's own value. A delete swap, or another target, does more than open a page.
 */
function swapsAsAPage(el, boosted) {
  const { defaultSwap } = window.htmx.config;
  let style = defaultSwap;
  let rest = (api.attributeValue(el, 'hx-swap') ?? '').trim();
  if (rest && !/^\S*:/.test(rest)) [, style, rest] = rest.match(/^(\S+)\s*(.*)$/); // as htmx reads it (htmx.js:1142-1150)
  try {
    const [swap, config] = [rest, boosted].map(text => api.HCON.parse(text));
    return [defaultSwap, 'none'].includes(style) && !api.attributeValue(el, 'hx-target')
      && !(isObject(swap) && 'target' in swap) && !(isObject(config) && ('swap' in config || 'target' in config));
  } catch {
    return false; // one that can't be read counts
  }
}

/** Every value of an htmx attribute that reaches el, with the element it is written on: [{ value, at }]. */
function writtenOn(el, name) {
  const found = [];
  api.attributeValue(el, name, undefined, (value, at) => { found.push({ value, at }); });
  return found;
}

/**
 * A boost or hx-config value changes what the request is or sends, read as htmx reads it, so that an escaped key counts.
 * One that doesn't parse counts too.
 */
function changesRequest(text, withHeaders) {
  const changes = one => isObject(one) && (['method', 'action', 'values', 'body'].some(key => key in one)
    || (withHeaders && 'headers' in one) || changes(one.request));
  try {
    return changes(api.HCON.parse(text));
  } catch {
    return true;
  }
}

/** This request of a link's fetches the page it names, and sends nothing along. */
const isItsPage = (link, { method, action, body }) => method === 'GET' && [...body ?? []].length === 0
  && toUrl(action)?.href === toUrl(link.getAttribute('href'))?.href.split('#')[0];

/**
 * The confirm of one htmx request, as { sentence, shown }, or null. `asked` is what htmx itself would ask. The nearest
 * mark wins: the control's or submitter's, then the owner's or form's, then a container's. A mark that covers the
 * step's control covers every primary request of the step, whoever owns it. For a `set` only a mark on the field itself
 * does, and any other covers just the field's own request. `opens`: the request is
 * the boost of a link that onlyOpens().
 */
function coverOf(step, { owner, submitter = null, asked, primary, opens = false }) {
  const { control } = step;
  const isOwn = [...control.els, control.acted?.el, step.submitter?.el].includes(step.mark);
  const reaches = primary && (isOwn || step.do !== 'set' || control.els.includes(owner));
  const mark = opens ? confirmMark(control, false)
    : (reaches && isOwn && step.mark) || markOf(owner, submitter) || (reaches ? step.mark : null);
  return sayingFor(step, mark, asked, owner, primary ? step.plain : `Send a request that follows from this? ${step.plain}`);
}

/** What another radio button of the group says is about that choice. It still asks, but in the client's own words. */
function sayingFor({ control, plan }, mark, asked, owner, plain) {
  const isOther = el => Boolean(plan) && el !== plan.target && control.els.includes(el);
  return saying(mark, asked && isOther(owner) ? 'js:' : asked, plain, owner, isOther(mark));
}

/** The confirm of a step's direct action, or null. An owner's js: code has the same one as a request of that owner would. */
function directCover(step, seen) {
  const { script } = seen;
  if (script) {
    const cover = predictedCover(step, script);
    return cover && { sentence: `${cover.sentence} ${RUNS_CODE}`, shown: `${cover.shown} ${RUNS_CODE}` };
  }
  const owner = step.control.request?.owner;
  const asked = owner && isLive(owner) ? api.attributeValue(owner, 'hx-confirm') : null;
  return sayingFor(step, directMark(step, seen), asked, owner, step.plain);
}

/**
 * The mark that a direct action is asked about with. A message counts as sending something where the mark that covers it
 * covers the control as well, as for any request that the step makes. A form's mark doesn't count for a link that only opens.
 */
function directMark(step, { senders }) {
  const { control, mark, plan, opens } = step;
  if (mark && senders.some(el => markOf(el) === mark)) return mark;
  return confirmMark(control, opens ? false : undefined, plan?.target);
}

const RUNS_CODE = 'This runs code on the page.';

/** The confirm that a request of this likely owner will have, as the markup stands. */
const predictedCover = (step, owner) => coverOf(step, {
  owner, submitter: stepSubmitter(step), asked: api.attributeValue(owner, 'hx-confirm'), primary: true,
  opens: owner === step.control.el && step.opens
});

/**
 * What foresee() says of the step, with `ask`, the confirm of its direct action, and `cover`, the first that it will
 * meet at all. A description and the step itself both come here, so they can't disagree.
 */
function predict(step) {
  step.mark = confirmMark(step.control, true, step.plan?.target);
  step.plain = plainWords(step);
  step.opens = onlyOpens(step.control); // read here, while the step still has the page
  const seen = foresee(step);
  const ask = seen.direct ? directCover(step, seen) : null;
  return { ...seen, ask, cover: ask ?? seen.owners.map(({ owner }) => predictedCover(step, owner)).find(Boolean) ?? null };
}

/** The sentence that using the control would ask, as an agent may read it, or null when nothing asks. */
function confirmOf(control) {
  const button = control.kind === 'form' ? control.page.defaultButton(control.el) : null;
  const submitter = button && !isHidden(button) ? { el: button } : null;
  return predict({ do: control.verbs[0] ?? 'set', control, submitter }).cover?.shown ?? null;
}

/** An option as a person is shown it: its label, and its value as well when the two differ. */
const choiceText = (label, value) => label && label !== value ? `${label} (${value})` : value;

/** What a `set` was asked to write. For a choice it is the options that were found, because an agent can word them its own way. */
function wantedOf({ control, plan, value }) {
  if (!plan || control.kind !== 'choice') return value;
  const texts = [plan.wanted].flat().map(el => choiceText(isRadio(el) ? elementLabel(el) : clean(el.label), el.value));
  return Array.isArray(plan.wanted) ? texts : texts[0];
}

/** The client's own words for a step, for a mark that has none (§10.3). Read now, because the page will change. */
function plainWords(step) {
  const { do: verb, control } = step;
  const value = wantedOf(step);
  if (verb !== 'set' || control.secret || value === undefined) return plainSentence(control, verb);
  const to = Array.isArray(value) ? value.map(quote).join(', ') || 'nothing' : typeof value === 'string' ? quote(value)
    : value ? 'on' : 'off';
  return `${plainSentence(control, verb).slice(0, -1)} to ${to}?`;
}

/**
 * Where an element stands: connected, and in which row. A morph can hand a held request's button or target to another
 * row, and the answer then lands there (§10.3 step 3).
 */
function placeOf(el) {
  if (!(el instanceof Element) || !domOf(el).isConnected) return null;
  const row = domOf(el).closest(ROW);
  if (!row) return 'no row';
  const { id, name } = readRow(row);
  return JSON.stringify([id, name]);
}
