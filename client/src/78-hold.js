// 78-hold: holding the real request while the rule and the person are asked, and checking it once more before it goes
// (§10.3 "hold the real one"). Whatever goes wrong here, a request that needed an answer and has none is not sent.

/** Called in htmx_config_request for every linked request. Gives false when the request must not go on. */
function prepare(link) {
  const { ctx, step, owner, followUp } = link;
  const { call } = step;
  if (ctx.request.method === 'DIALOG') return true;
  if (step.closed && !followUp) return deny(link, step.closed, 'The step had already ended.');
  link.asked = ctx.confirm;
  link.cover = coverOf(step, { owner, submitter: ctx.sourceEvent?.submitter, asked: ctx.confirm, primary: !followUp });
  link.fields = fieldsFor(ctx, call);
  link.isPrivate = markedBy(step.control.el, 'secret') !== null || markedBy(owner, 'secret') !== null;
  link.places = [placeOf(step.control.el), placeOf(ctx.target)];
  link.target = ctx.target;
  link.guarded = link.cover !== null || call.rules.allow !== null;
  if (isScript(ctx.request.action)) return allowScript(link);
  // htmx fires htmx:confirm only when this is set (htmx.js:567-570).
  if (link.guarded) ctx.confirm = ctx.confirm || 'handrail';
  else releaseField(link, true); // nothing stands in its way, so the new value stays
  link.setTo = ctx.confirm;
  return true;
}

/** A js: action runs before htmx would ask, so it can't be held. It goes on only with an answer there already. */
function allowScript(link) {
  const { step, ctx, cover } = link;
  const { call, grant } = step;
  if (grant?.script === link.owner && grant.action === ctx.request.action) {
    step.grant = null; // one approval covers one action
    return true;
  }
  const answer = askRule(call, subjectOf(link), link.stopper.signal);
  if (answer === 'approve' && ruleMayApprove(call)) {
    if (cover) step.approvedBy = 'rule';
    return true;
  }
  if (cover && answer !== false) return deny(link, 'needs-person', 'It runs code on the page, which needs an answer first.');
  if (answer !== true) return deny(link, 'refused', 'The page\'s rule doesn\'t permit it.');
  return true;
}

/** What `allow` gets about a linked request (§10.4). */
function subjectOf({ step, ctx, fields, cover, isPrivate }) {
  const subject = { ...step.aboutStep };
  if (isScript(ctx.request.action)) {
    subject.entries = describeEntries([...ctx.request.body].map(pair => [...pair, true]), fields, isPrivate);
  } else {
    subject.request = describeRequest(ctx.request.method, ctx.request.action, isPrivate);
    subject.entries = requestEntries(ctx.request, fields, isPrivate);
  }
  if (cover) subject.sentence = cover.sentence;
  return subject;
}

onHook('htmx_confirm', (el, detail) => {
  const { ctx } = detail;
  const link = links.get(ctx);
  if (!link) {
    notePageQuestion(ctx);
    return undefined;
  }
  // False keeps window.confirm, and the page's own listeners, out of it.
  link.settle = isApproved => {
    link.settle = null;
    (isApproved ? detail.issueRequest : detail.dropRequest)();
  };
  decide(link).catch(error => {
    report(error);
    deny(link, 'refused', 'Something went wrong while it was being decided.');
  });
  return false;
});

async function decide(link) {
  const { ctx, step, stopper } = link;
  const { call } = step;
  for (const signal of [ctx.request.signal, call.stopper.signal]) {
    if (signal?.aborted) return deny(link, 'aborted', 'The request was cancelled.');
    signal?.addEventListener('abort', () => stopper.abort('aborted'), { once: true });
  }
  // Another extension or a listener has set the question since.
  if (ctx.confirm !== link.setTo) {
    const asked = ctx.confirm === 'handrail' ? null : ctx.confirm;
    const words = saying(null, asked, step.plain, link.owner);
    link.cover = link.cover ? { sentence: `${link.cover.sentence} ${words.sentence}`, shown: link.cover.shown } : words;
  }
  link.print = printRequest(ctx.request);
  const subject = subjectOf(link);
  let answer = askRule(call, subject, stopper.signal);
  if (isPromise(answer)) {
    hold(link);
    answer = await answer;
  }
  if (answer === 'aborted') return deny(link, stopper.signal.reason, 'The request was cancelled.');
  if (!answer) return deny(link, 'refused', 'The page\'s rule doesn\'t permit it.');
  if (!link.cover) return approve(link, null);
  if (answer === 'approve' && ruleMayApprove(call)) return approve(link, 'rule');
  if (!call.rules.confirm) return deny(link, 'needs-person', 'It needs a person\'s approval, and this page has no way to ask.');
  hold(link);
  const { control, value, ...asking } = subject;
  asking.control = step.short;
  return settleWith(link, await askPerson(call, asking, link.cover.shown, stopper.signal));
}

function settleWith(link, answer) {
  if (answer === 'yes') return approve(link, 'person');
  if (answer === 'no') declined.add(link.step.key);
  const [code, text] = refusals[answer] ?? [answer, 'The request was cancelled.'];
  return deny(link, code, text);
}

/** What a person's answer other than yes comes to. */
const refusals = {
  no: ['declined', 'The person declined.'],
  threw: ['declined', 'The page\'s confirm handler failed, which counts as a no.'],
  slow: ['needs-person', 'Nobody answered in time.']
};

/** The request is now waiting for an answer. Its step's clock stops, and a field it came from gets its old value. */
function hold(link) {
  if (link.held) return;
  link.held = true;
  link.step.clock.pause();
  holdField(link);
}

function unhold(link) {
  if (!link.held) return;
  link.held = false;
  link.step.clock.resume();
}

function approve(link, by) {
  if (link.denied || !link.settle) return;
  if (link.stopper.signal.aborted) {
    deny(link, 'aborted', 'The request was cancelled.');
    return;
  }
  const { step } = link;
  const places = [placeOf(step.control.el), placeOf(link.target)];
  link.detached = link.held === true && places.some((place, i) => place !== link.places[i]);
  link.approved = true;
  link.approvedBy = by;
  unhold(link);
  releaseField(link, true);
  link.settle(true);
}

/** Stop a linked request, wherever it has got to. Gives false, which is what a hook returns to cancel. */
function deny(link, code, message) {
  if (!link.denied && !link.ended) {
    link.denied = { code, message };
    unhold(link);
    releaseField(link, false);
    link.settle?.(false);
    link.stopper.abort(code); // whoever is still being asked can stop
  }
  return false;
}
