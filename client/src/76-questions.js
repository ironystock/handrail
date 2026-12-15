// 76-questions: asking the page's rule and the person, one person's question at a time (§10.3, §10.4, §10.5).

/** Questions of ours that are waiting for an answer: { shown }. `shown` is null for a rule's. */
const questions = new Set();
/** ctx -> sentence, for the page's own htmx:confirm about a request that isn't linked. */
const pageQuestions = new Map();

/** While this holds, no step is dispatched: an agent could press the button that answers (§10.5). */
const isAsking = () => questions.size > 0 || pageQuestions.size > 0;

later.waitingFor = () => [...questions].find(({ shown }) => shown)?.shown ?? [...pageQuestions.values()][0] ?? null;

function openQuestion(shown = null) {
  const question = { shown };
  questions.add(question);
  return () => {
    questions.delete(question);
    changed();
  };
}

/**
 * Wait for a promise. Gives { answer }, or { ended }: 'slow' after confirmTimeout, 'threw', or the reason that `stop`
 * was aborted with. Unless it was answered, `controller` is aborted, which tells whoever was asked to give up.
 */
function answerOf(promise, stop, controller = null, limit = configured('confirmTimeout')) {
  return new Promise(resolve => {
    let timer = null;
    const finish = result => {
      clearTimeout(timer);
      stop.removeEventListener('abort', stopped);
      if (!('answer' in result)) controller?.abort();
      resolve(result);
    };
    const stopped = () => finish({ ended: stop.reason });
    if (limit !== Infinity) timer = setTimeout(() => finish({ ended: 'slow' }), timerMs(limit));
    stop.addEventListener('abort', stopped);
    promise.then(answer => finish({ answer }), error => {
      report(error);
      finish({ ended: 'threw' });
    });
    if (stop.aborted) stopped();
  });
}

/**
 * Ask the page's `allow`. Gives 'approve', true, false, or 'aborted', or a promise of one, and never throws. A rule
 * that answers at once asks no question. One that takes too long, throws, or says anything else refuses (§10.4).
 */
function askRule({ rules }, subject, stop) {
  if (!rules.allow) return true;
  if (stop.aborted) return 'aborted';
  const controller = new AbortController();
  const close = openQuestion(); // also while it runs: a rule that calls act and waits for it would wait for itself
  let answer;
  try {
    answer = rules.allow(structuredClone(subject), { signal: controller.signal });
    if (!isPromise(answer)) {
      close();
      return answer === true || answer === 'approve' ? answer : false;
    }
    changed(); // a step that waits for a queue gives up now (§10.5)
  } catch (error) {
    report(error);
    close();
    return false;
  }
  return answerOf(Promise.resolve(answer), stop, controller).then(result => {
    close();
    if (result.answer === true || result.answer === 'approve') return result.answer;
    return ['slow', 'threw', undefined].includes(result.ended) ? false : 'aborted';
  });
}

/** 'approve' answers a confirm only with ruleApproval, and never for a browser's agent (§10.4). */
const ruleMayApprove = ({ via, rules }) => rules.ruleApproval === true && rules.allow !== null && via === 'page';

/** A copy without the characters that a person can't see, or that make them see something else. */
const visible = subject => JSON.parse(JSON.stringify(subject), (key, value) =>
  typeof value === 'string' ? value.replace(UNSEEN, '') : value);

/** How long after an answer the next question opens, in ms, so that a double-click can't answer it. Provisional. */
const ANSWER_GAP = 500;
/** Resolves when the next question may open. */
let turn = Promise.resolve();

/**
 * Ask the person. Gives 'yes', 'no', 'slow', 'threw' or the reason that `stop` was aborted with. Only `true` is a yes.
 */
async function askPerson({ rules }, subject, shown, stop, isMoot) {
  const close = openQuestion(shown);
  changed();
  const before = turn;
  let done;
  turn = Promise.all([before, new Promise(resolve => { done = resolve; })]);
  try {
    const waited = await answerOf(before, stop, null, Infinity);
    if (waited.ended) return waited.ended;
    if (isMoot()) return 'no';
    const controller = new AbortController();
    let promise;
    try {
      promise = Promise.resolve(rules.confirm(visible(subject), { signal: controller.signal }));
    } catch (error) {
      report(error);
      return 'threw';
    }
    const { answer, ended } = await answerOf(promise, stop, controller);
    return ended ?? (answer === true ? 'yes' : 'no');
  } finally {
    setTimeout(done, ANSWER_GAP);
    close();
  }
}

/** Steps that a person has said no to since they last touched the page (§10.3). */
const declined = new Set();

/** What a person's answer other than yes comes to. */
const refusals = {
  no: ['declined', 'The person declined.'],
  threw: ['declined', 'The page\'s confirm handler failed, which counts as a no.'],
  slow: ['needs-person', 'Nobody answered in time.']
};

/**
 * Ask the person about a step or one of its requests. Gives null for a yes, else why not, as [code, text]. Once they
 * have said no to the step, its other questions, which wait their turn, are not asked (§10.3).
 */
async function whyNotApproved(step, subject, shown, stop) {
  const { call, key, short } = step;
  const said = await askPerson(call, { ...subject, control: short }, shown, stop, () => step.saidNo === true);
  if (said === 'yes') return null;
  if (said === 'no') {
    declined.add(key);
    step.saidNo = true;
  }
  return refusals[said] ?? [said, 'The request was cancelled.'];
}

/** A form, its submit button and that button's label are one action, so naming another doesn't get a second question. */
function stepKey(step) {
  const { do: verb, control, submitter } = step;
  const used = control.acted ?? control;
  const form = verb === 'press' && isSubmitButton(used.el) ? formOf(used.el) : null;
  const [action, named, clicked] = form ? ['submit', control.page.controlOf(form), used] : [verb, used, submitter];
  return JSON.stringify([action, named.print, clicked?.print ?? null, wantedOf(step) ?? null]);
}

onStart(() => {
  // A press or key in the client's own question answers it. It isn't the person going back to the page.
  const forget = event => { if (event.isTrusted && ![...questions].some(({ shown }) => shown)) declined.clear(); };
  window.addEventListener('pointerdown', forget, true);
  window.addEventListener('keydown', forget, true);
});

// The page's own question about someone else's request. It ends when the request goes out, ends or is aborted.
function notePageQuestion(ctx) {
  const words = isScript(ctx.confirm) || isUnreadable(ctx.sourceElement) ? '' : clean(ctx.confirm);
  pageQuestions.set(ctx, words || 'The page is asking a question.');
  changed();
  ctx.request.signal?.addEventListener('abort', () => endPageQuestion(ctx), { once: true });
}

function endPageQuestion(ctx) {
  if (pageQuestions.delete(ctx)) changed();
}

onHook('htmx_before_request', (el, { ctx }) => endPageQuestion(ctx));
onHook('htmx_finally_request', (el, { ctx }) => endPageQuestion(ctx));
