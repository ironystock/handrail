// What a handrail conformance case can put in a call: the page's rules and handlers, signals and numbers (format
// handrail-conformance/1, FUNCTIONS.md). Every case page loads it after htmx, before harness.js and the client under
// test. A case names a function and gives it plain data. Nothing here evaluates code that came from a case.
(() => {
  'use strict';
  /** What the runner can read back: the client's events, the questions put to the confirm handler, the rules' calls. */
  const record = { events: [], asked: [], withdrawn: 0, rules: {} };
  /** Questions that wait for the runner's answer, oldest first: { resolve, answered }. */
  const questions = [];
  /** Signals made for a call, and gates that a rule waits at, by the case's names for them. */
  const controllers = new Map();
  const gates = new Map();

  /** A value as JSON would carry it. Elements and functions become null, so a record can always be read back. */
  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value, (key, one) =>
    typeof one === 'function' || one instanceof Node ? null : one));

  function gate(name) {
    if (!gates.has(name)) {
      let open;
      const opened = new Promise(resolve => { open = resolve; });
      gates.set(name, { opened, open });
    }
    return gates.get(name);
  }

  /** Whether `value` has everything that `want` names, at any depth. A list has the same length. */
  function fits(value, want) {
    if (want === null || typeof want !== 'object') return Object.is(value, want);
    if (value === null || typeof value !== 'object' || Array.isArray(value) !== Array.isArray(want)) return false;
    if (Array.isArray(want) && value.length !== want.length) return false;
    return Object.entries(want).every(([key, one]) => fits(value[key], one));
  }

  /** Give `value`, or throw: at once, as a promise, after a while, or when the runner opens a gate. */
  function end({ throws, promise, after, gate: name }, value) {
    const finish = () => {
      if (throws) throw new Error('the function of the case threw');
      return value;
    };
    if (name !== undefined) return gate(name).opened.then(finish);
    if (after !== undefined) return new Promise(done => setTimeout(done, after)).then(finish);
    return promise ? Promise.resolve().then(finish) : finish();
  }

  /** The functions a case can name with { "$fn": … }. */
  const makers = {
    // An allow rule (§10.4) that records what it is shown under record.rules[log]. The first of `rules` whose `when`
    // fits what it is shown says how it ends, else its own members do.
    allow: ({ log = 'allow', only = 'all', rules = [], ...otherwise }) => about => {
      if (only !== 'requests' || about?.request) (record.rules[log] ??= []).push(clone(about));
      const how = rules.find(({ when }) => fits(about, when)) ?? otherwise;
      return end(how, 'returns' in how ? how.returns : true);
    },
    // A confirm handler (§10.3) that records the subject, and counts questions withdrawn by their signal. With
    // `answer` or `throws` it ends by itself; without, it waits for the runner's { "answer": … } step.
    confirm: spec => (subject, { signal } = {}) => {
      record.asked.push(clone(subject));
      signal?.addEventListener('abort', () => { record.withdrawn += 1; }, { once: true });
      if ('answer' in spec || spec.throws) return end(spec, spec.answer);
      return new Promise(resolve => questions.push({ resolve, answered: false }));
    }
  };

  /** Turn the case's tagged values into what they stand for. */
  function revive(value) {
    if (Array.isArray(value)) return value.map(revive);
    if (value === null || typeof value !== 'object') return value;
    if ('$number' in value) return Number(value.$number);
    if ('$fn' in value) {
      if (!Object.hasOwn(makers, value.$fn)) throw new Error(`conformance: no function called ${value.$fn}`);
      return makers[value.$fn](value);
    }
    if ('$signal' in value) {
      const controller = new AbortController();
      if (value.aborted) controller.abort();
      controllers.set(value.$signal, controller);
      return controller.signal;
    }
    return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, revive(one)]));
  }

  /** The shared scripts' own object. actions.js and harness.js add to it, and harness.js freezes it. */
  window.handrailConformance = {
    clone, revive,
    /** The record itself, for harness.js. The runner reads a copy, through record(). */
    kept: record,
    record: () => clone(record),
    /** Let the rules that wait at this gate end. A gate stays open. */
    release: name => gate(name).open(),
    abort(name) {
      if (!controllers.has(name)) throw new Error(`conformance: no signal called ${name}`);
      controllers.get(name).abort();
    },
    /** Answers the oldest question that hasn't been answered. False if none is waiting yet. */
    answer(yes) {
      const question = questions.find(one => !one.answered);
      if (!question) return false;
      question.answered = true;
      question.resolve(yes);
      return true;
    }
  };
})();
