// 94-calls: the queue of calls, cancelling them, and leaving the page (§4.5, §9.5, §9.6, §10.5).

const WAITING_MAX = 20;
/** How long the steps of calls may run on, in ms, before the page gets a turn (§10.5). */
const BUSY_MAX = 50;
let busySince = 0;

/** Calls that haven't begun, in order. One queue for the whole document. */
const waitingCalls = [];
let runningCall = null;

/**
 * Take a call. `via` says how it arrived and is given by the client's own code, never by the caller. The page's rules
 * are the ones in force now, and they stay with everything the call causes (§9.1). A call from WebMCP brings the rule it
 * was published with, and both must permit (§10.4); neither may answer a confirm. `named` is { name, missing } for a call
 * of a named tool (95-invoke.js): `given` is then its input, and its steps are worked out when it begins. Its name makes
 * each `set` match options by value.
 */
function startCall(given, options, via, published = null, named = null) {
  const rules = via === 'webmcp' ? { ...settings, allow: bothRules(settings.allow, published), ruleApproval: false } : { ...settings };
  const call = { via, tool: named?.name ?? null, rules, results: [], forms: [], setFields: makeFieldSet(),
    stop: null, stopper: new AbortController(), step: null, before: null };
  return new Promise(resolve => {
    const refuse = (error, step) => resolve(resultOf(call, { error: step ? { step, ...error } : error }));
    const input = copyOf(given);
    const problem = named ? inputProblem(input) : shapeProblem(input);
    if (problem) return refuse(fail(problem.code ?? 'bad-call', problem.text).error, problem.step);
    let signal = null;
    try {
      signal = options?.signal ?? null;
      if (signal !== null) signal = AbortSignal.any([signal]); // throws for anything else
    } catch {
      return refuse(fail('bad-call', 'signal must be an AbortSignal.').error);
    }
    if (signal?.aborted) return refuse(abortedError());
    if (isAsking()) return refuse(busy());
    if (waitingCalls.length >= WAITING_MAX) return refuse(fail('busy', 'Too many calls are waiting. Wait for one to end, then try again.').error);
    if (named) call.named = { ...named, input };
    else call.steps = input.steps;
    // Once the call has ended, the caller's signal keeps nothing of it. A signal can be given to many calls.
    const stop = () => abortCall(call);
    signal?.addEventListener('abort', stop, { once: true });
    call.settle = result => {
      signal?.removeEventListener('abort', stop);
      resolve(result);
    };
    waitingCalls.push(call);
    if (!runningCall) busySince = performance.now();
    runNext();
    return undefined;
  });
}

const abortedError = () => fail('aborted', 'The call was cancelled before it began.').error;

function abortCall(call) {
  const at = waitingCalls.indexOf(call);
  if (at !== -1) {
    waitingCalls.splice(at, 1);
    call.settle(resultOf(call, { error: abortedError() }));
  }
  stopCall(call, { aborted: true });
}

/** End a call where it stands. Its questions are withdrawn and its held requests are dropped. */
function stopCall(call, stop) {
  call.stop ??= stop;
  call.stopper.abort('aborted');
  changed();
}

/** Forget everything that was going on, for a page that came back from the back/forward cache (§9.6). */
function startAfresh() {
  for (const call of [...waitingCalls]) abortCall(call);
  if (runningCall) stopCall(runningCall, { aborted: true });
  for (const link of inFlight) if (!link.sent) deny(link, 'aborted', 'The page was left and came back.');
  // So are the page's own questions. One that is still open would otherwise keep every call busy for good.
  pageQuestions.clear();
  changed();
}

onStart(() => window.addEventListener('pageshow', event => { if (event.persisted) startAfresh(); }));

/** The document is being replaced. A queued call must not start something that would replace the navigation (§9.6). */
function leave(url, isPrivate) {
  for (const call of [...waitingCalls]) abortCall(call);
  if (runningCall) stopCall(runningCall, { navigating: isPrivate ? url.origin : url.href.split(/[?#]/)[0] });
}

async function runNext() {
  if (runningCall || waitingCalls.length === 0) return;
  const call = waitingCalls.shift();
  runningCall = call;
  let result;
  try {
    result = call.named ? beginNamed(call) : null; // a named tool's steps, from the page as it is now
    if (!result) {
      call.before = look();
      result = resultOf(call, await runSteps(call));
    }
  } catch (error) {
    report(error);
    result = { ok: false, steps: call.results, error: fail('refused', 'handrail failed. Tell the person.', { outcome: 'unknown' }).error,
      appeared: [], gone: [], values: [], messages: [], url: pageUrl() };
  }
  runningCall = null;
  call.before = null; // late requests still refer to the call
  if (call.steps) announceAct(call, result); // not for a named call that never began
  call.settle(result);
  runNext();
}

/** Run the steps in order, and stop at the first that fails. Gives { error } or { stopped } or {}. */
async function runSteps(call) {
  for (const [i, spec] of call.steps.entries()) {
    const number = i + 1;
    if (performance.now() - busySince > BUSY_MAX) {
      const { port1, port2 } = new MessageChannel(); // not a timer, which a hidden tab slows down
      await new Promise(done => { port1.onmessage = done; port2.postMessage(null); });
      port1.close();
      busySince = performance.now();
    }
    if (call.stop?.aborted) return { error: { step: number, ...fail('aborted', 'The call was cancelled.').error } };
    if (call.stop) return { stopped: { step: number, reason: 'navigating' } };
    const step = makeStep(call, spec, number);
    call.step = step;
    let error;
    try {
      error = await runStep(step);
    } catch (thrown) {
      report(thrown);
      error = fail('refused', 'handrail failed in this step. Tell the person.', { outcome: step.isDispatched ? 'unknown' : 'not-done' }).error;
    }
    if (call.stop?.aborted) error ??= whyAborted(step);
    endStep(step, error);
    if (error) return { error: { step: number, ...error } };
    if (call.stop && !step.isDispatched) return { stopped: { step: number, reason: 'navigating' } };
  }
  return {};
}

function whyAborted(step) {
  const isOut = wasSent(step); // a request, or a message over a WebSocket
  const text = isOut ? 'The call was cancelled after something was sent. Check the page before you repeat it.'
    : 'The call was cancelled, and nothing was sent.';
  return fail('aborted', text, { outcome: isOut ? 'unknown' : 'not-done' }).error;
}

/** From here on the step's requests are late ones. One that isn't out yet only goes if the step succeeded. */
function endStep(step, error) {
  const { call } = step;
  step.clock.stop();
  step.over = true;
  if (step.isDispatched) setTimeout(() => recentSteps.delete(step), LATE_MS);
  // What a late request still needs. The rest is the whole page as it was.
  if (step.control) {
    const { el, els, acted } = step.control;
    step.control = { el, els, acted: acted && { el: acted.el } };
    step.submitter &&= { el: step.submitter.el };
  }
  if (error) step.closed ??= 'aborted';
  if (step.form) call.forms.push(step.form);
  if (step.isDispatched || (step.do === 'expect' && !error)) call.results.push(stepEntry(step));
  call.step = null;
  announceStepEnd(step, error);
}
