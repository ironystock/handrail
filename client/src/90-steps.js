// 90-steps: one step, in the order of §10.5. Nothing here may be reordered.

function makeStep(call, spec, number) {
  const { do: verb, value, state } = spec;
  return { call, spec, number, do: verb, value, state, control: null, submitter: null, links: [], events: [],
    toggling: [], coming: new Set(), change: null, plan: null, grant: null, approvedBy: null,
    closed: null, over: false, endedAt: null, isDispatched: false, unchanged: false,
    // For 77-guard.js: what may still be clicked, left by or sent once, and what it had to stop.
    clicks: new Set(), granted: null, senders: new Set(), isHolding: false, stopped: null, stoppedLater: null,
    clock: makeClock(configured('timeout')) };
}

/** Run a step. Gives null or an error. Only runSteps calls this, and it catches what is thrown. */
async function runStep(step) {
  const { call } = step;
  if (isAsking()) return busy();
  // 2. Resolve, and 3. reachable, enabled, valid.
  if (step.do === 'expect') return expectStep(step)?.error ?? null;
  const unfit = identify(step, step.spec) ?? whyUnfit(step);
  if (unfit) return unfit.error;

  // 4. The rule, for the step.
  const seen = foresee(step);
  const ask = seen.direct ? directCover(step, seen) : null;
  describeStep(step, seen, ask);
  const print = printDirect(step, seen, ask);
  let answer = askRule(call, step.subject, call.stopper.signal);
  if (isPromise(answer)) answer = await pausing(step, answer);
  if (call.stop) return null; // runSteps says so
  if (!answer) return stepError(step, 'refused', 'The page\'s rule doesn\'t permit it.');

  // 5. The confirm, as the markup predicts it.
  if (declined.has(step.key)) return stepError(step, 'declined', 'A person has just declined this.');
  const mayApprove = ruleMayApprove(call);
  const predicted = ask ?? seen.owners.map(({ owner }) => predictedCover(step, owner)).find(Boolean);
  if (predicted && !call.rules.confirm && !mayApprove) return needsPerson(step);

  // 6. The confirm, before dispatch.
  if (ask) {
    if (answer === 'approve' && mayApprove) step.approvedBy = 'rule';
    else if (!call.rules.confirm) return needsPerson(step);
    else {
      const { control, value, ...asking } = step.subject;
      asking.control = step.short;
      // Nothing is sent, so the entries can't show the new value.
      if (step.do === 'set') asking.value = value;
      const said = await pausing(step, askPerson(call, asking, ask.shown, call.stopper.signal));
      if (call.stop) return null;
      if (said !== 'yes') {
        if (said === 'no') declined.add(step.key);
        return stepError(step, ...(refusals[said] ?? ['aborted', 'It was cancelled.']));
      }
      step.approvedBy = 'person';
    }
  }

  for (let isAnnounced = false; ;) {
    // 7. A free queue.
    const free = await until(step, () => isAsking() || areFree(likelyOwners(step)));
    if (free === 'stopped') return null;
    if (free === 'timeout') return stepError(step, 'timeout', 'The page was still busy with an earlier request.');
    if (isAsking()) return busy();
    // 8. The event.
    if (!isAnnounced && !announceStep(step)) return stepError(step, 'refused', 'The page cancelled the step.');
    isAnnounced = true;
    // 9. Check again. From here to the dispatch nothing is awaited, so nothing else can run.
    if (call.stop) return null;
    if (isAsking()) return busy();
    const gone = identify(step, { do: step.do, ref: step.ref }) ?? whyUnfit(step);
    if (gone) return gone.error;
    const now = foresee(step);
    if (!areFree(now.owners)) continue; // a listener of the event has just used it
    const cover = now.direct ? directCover(step, now) : null;
    if (printDirect(step, now, cover) !== print) {
      return stepError(step, 'changed', 'What it would do has changed since it was looked at.', { control: describe(step.control) });
    }
    // 10. Dispatch. 11 happens while htmx holds each request (78-hold.js).
    const failed = dispatch(step, now, cover, Boolean(predicted));
    if (failed) return failed.error;
    break;
  }
  // 12. Wait.
  return conclude(step, await until(step, () => isSettled(step)));
}

const busy = () =>
  fail('busy', 'The page is asking about something else. Wait for the answer, then try again.').error;

const needsPerson = step => stepError(step, 'needs-person',
  'It needs a person\'s approval, and this page has no way to ask. Ask the person to do it themselves.');

const areFree = owners => owners.every(({ owner }) => !isOccupied(queueOf(owner)));

async function pausing({ clock }, promise) {
  clock.pause();
  try {
    return await promise;
  } finally {
    clock.resume();
  }
}

/** Resolve the control and, for a submit, the form and its submitter. Gives an { error } or null. */
function identify(step, spec) {
  const found = resolveStep(spec);
  if (found.error) return found;
  const submitter = found.submitter ?? null;
  if (step.ref && submitter?.print !== step.submitter?.print) {
    return fail('changed', `The button that submits ${nameOf(found.control)} has changed. Look again, then decide.`,
      { control: describe(found.control) });
  }
  Object.assign(step, { control: found.control, submitter });
  // A form that isn't listed is looked up again through its button.
  const isListed = found.control.page.all.includes(found.control);
  step.ref = refFor(isListed ? found.control : submitter ?? found.control);
  step.short = describeShort(found.control);
  step.description = describe(found.control);
  step.plain = plainWords(step);
  return null;
}

/** Everything a rule, a person or an event may be told about the step. Fixed now, because the page will change. */
function describeStep(step, seen, ask) {
  const { direct, native } = seen;
  const { call, control, submitter, value } = step;
  step.key = stepKey(step);
  step.form = noteForm(control, stepForm(step));
  const subject = { do: step.do, control: step.description, via: call.via };
  if (value !== undefined) subject.value = control.secret ? (value === '' ? '' : SECRET) : value;
  if (submitter) subject.submitter = describeShort(submitter);
  else if (control.acted && stepSubmitter(step)) subject.submitter = describeShort(control.acted);
  step.aboutStep = subject; // what every question about the step's requests starts from
  step.subject = { ...subject };
  if (ask) step.subject.sentence = ask.sentence;
  // Reading a form's entries fires its formdata event, so only when somebody will see them.
  if (!direct || (call.rules.allow === null && !ask)) return;
  const isPrivate = isPrivateUse(control, stepForm(step));
  if (native) step.subject.request = describeRequest(native.method, native.url, isPrivate);
  const pairs = directPairs(step, seen);
  if (pairs) step.subject.entries = describeEntries(pairs, directFields(step), isPrivate);
}

/** A direct action as it was asked about, to compare with just before it (§10.3). null when nothing depends on it. */
function printDirect(step, seen, ask) {
  const { direct, native } = seen;
  if (!direct) return null;
  const isJudged = step.call.rules.allow !== null || ask !== null;
  if (!isJudged) return null;
  const button = stepSubmitter(step);
  return JSON.stringify([ask?.sentence ?? null, native && [native.method, native.url.href], button
    && [button.value, button.getAttribute('formaction'), button.getAttribute('formmethod')],
  pairsPrint(directPairs(step, seen) ?? [])]);
}
