// 91-dispatch: doing the step, and deciding how it went (§9.3 to §9.6).

/** Dispatch a step that has passed every check. Synchronous, so nothing can change on the way. Gives null or an { error }. */
function dispatch(step, seen, cover, isPredicted) {
  const { allow } = step.call.rules;
  step.seen = seen;
  step.grant = cover && seen.script ? { script: seen.script, action: scriptOf(step, seen.script) } : null;
  // A native action that nobody was asked about mustn't slip out while a request of the same step is held.
  const holdsSome = seen.owners.some(({ owner }) => owner !== seen.script) && (allow !== null || isPredicted);
  const isAsked = seen.direct && (allow !== null || cover !== null);
  const unguard = holdsSome && !isAsked ? guardNative(step) : null;
  hearTriggers(document.documentElement);
  const before = openStates();
  let failed = null;
  step.isDispatched = true;
  dispatching = step;
  try {
    failed = perform(step);
  } finally {
    dispatching = null;
    unguard?.();
  }
  noteChanges(before, step, { step, followUp: false });
  expectDelayed(step, seen.owners);
  const address = nativeAddress(step);
  if (address) leave(address);
  return failed;
}

/** The js: action as htmx will have it: it cuts everything from the first #. */
const scriptOf = (step, owner) =>
  api.determineMethodAndAction(owner, { submitter: stepSubmitter(step) }).action.split('#')[0];

/** Decide how a dispatched step went. `ended` is what until() gave. Gives null or an error. */
function conclude(step, ended) {
  const { links: made, seen } = step;
  if (step.wentNative) {
    return stepError(step, 'needs-person', 'The browser would have sent it without waiting for an answer. Ask the person to do it.',
      { outcome: outcomeSoFar(made) });
  }
  if (ended === 'stopped') return null; // runSteps says why
  const primary = made.filter(({ followUp }) => !followUp);
  if (primary.length === 0 && wasInvalid(step)) {
    return stepError(step, 'invalid', 'The form has values that aren\'t accepted, so the browser didn\'t send it. Correct the fields.',
      { fields: invalidFields(step) });
  }
  if (ended === 'timeout' && (isWaitingForDelayed(step) || primary.some(link => !link.ended))) return timedOut(step, primary);
  const failed = primary.find(({ result }) => result.code);
  if (failed) return requestError(step, failed, primary);
  step.warnings = warningsOf(step, made);
  const isQuiet = made.length === 0 && seen.owners.length > 0 && !step.unchanged;
  if (isQuiet) step.warnings.push({ code: 'no-request', message: warnings['no-request'] });
  return null;
}

/** Only when the step tried to send something: page scripts call checkValidity() for their own reasons. */
const wasInvalid = step => step.events.some(({ type }) => type === 'invalid')
  && (submits(step) || step.seen.owners.length > 0);

/** What isn't sent by now must not be sent later, or "not-done" would be untrue. What was sent isn't aborted (§9.5). */
function timedOut(step, primary) {
  step.closed = 'timeout';
  const outcome = outcomeSoFar(primary);
  const text = {
    'not-done': 'Nothing was sent in time, and nothing will be.',
    done: 'The server accepted it, but the page hasn\'t finished showing it. Don\'t repeat it.',
    unknown: 'It was sent and may still succeed. Check the page before you repeat it.'
  }[outcome];
  return stepError(step, 'timeout', text, { outcome });
}

function outcomeSoFar(primary) {
  const sent = primary.filter(link => link.sent || link.ctx.response);
  if (sent.length === 0) return 'not-done';
  return primary.every(({ ctx }) => ctx.response && ctx.response.status < 400) ? 'done' : 'unknown';
}

/** The error of a step whose request failed. If another of its requests got through, nobody knows what was done. */
function requestError(step, { result }, primary) {
  const isMixed = primary.some(link => link.result.code === null && (link.sent || link.ctx.response));
  const extra = { outcome: isMixed ? 'unknown' : result.outcome };
  if (result.code === 'http') extra.fields = invalidFields(step);
  return stepError(step, result.code, `${result.message} ${advice[result.code] ?? ''}`.trim(), extra);
}

const advice = {
  refused: 'Stop, and tell the person.', declined: 'Stop.', dropped: 'Try once more.',
  'needs-person': 'Ask the person to do it themselves.', http: 'Read the result, the fields and the messages.',
  'not-shown': 'Don\'t repeat it; look at the page.', network: 'Check the page before you repeat it.',
  timeout: 'Check the page before you repeat it.', aborted: 'Check the page before you repeat it.',
  changed: 'It was not sent. Read the page again, then decide.'
};

const warnings = {
  'no-request': 'This control looks as if it makes a request, but none was seen.',
  'follow-up-pending': 'A later request hadn\'t finished when the time ran out.',
  streaming: 'The answer is still arriving.',
  detached: 'The control or the place for the answer has gone or is now another row\'s, so the page may not show it, or may show it in the wrong row.',
  'not-swapped': 'Something on the page took the answer over.'
};

function warningsOf(step, made) {
  const out = [];
  const add = (code, message = warnings[code]) => {
    if (!out.some(one => one.code === code && one.message === message)) out.push({ code, message });
  };
  for (const { followUp, ended, result } of made) {
    if (!ended) add('follow-up-pending');
    else if (followUp && result.code) add('follow-up-failed', `A later request failed as ${result.code}. ${result.message}`);
    else if (result.warning) add(result.warning);
  }
  return out;
}
