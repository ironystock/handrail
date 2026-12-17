// The page side of the handrail conformance runner (format handrail-conformance/1). Every case page loads it after
// htmx and the client under test. It holds no case of its own: what a case configures comes in as data, in this
// script tag's data-setup, or as JSON from the runner. Nothing here evaluates code that came from a case.
(() => {
  'use strict';
  const setup = JSON.parse(document.currentScript?.dataset.setup || '{}');
  /** What the runner can read back: the client's events, the questions put to the confirm handler, the rules' calls. */
  const record = { events: [], asked: [], withdrawn: 0, rules: {} };
  /** Questions that wait for the runner's answer, oldest first: { resolve, answered }. */
  const questions = [];
  /** Signals made for a call's `{ signal }`, and calls started but not yet awaited, by the case's names for them. */
  const controllers = new Map();
  const pending = new Map();

  /** A value as JSON would carry it. Elements and functions become null, so a record can always be read back. */
  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value, (key, one) =>
    typeof one === 'function' || one instanceof Node ? null : one));

  function find(selector) {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`conformance: nothing on the page matches ${selector}`);
    return el;
  }

  /** The functions a case can name with { "$fn": … }: the page's rules and handlers, as plain data says. */
  const makers = {
    // An allow rule (§10.4) that records what it is shown under record.rules[log], and gives `returns`.
    allow: ({ log = 'allow', only = 'all', returns = true }) => about => {
      if (only !== 'requests' || about?.request) (record.rules[log] ??= []).push(clone(about));
      return returns;
    },
    // A confirm handler (§10.3) that records the subject, and counts questions withdrawn by their signal. With
    // `answer` it answers at once; without, it waits for the runner's { "answer": … } step.
    confirm: spec => (subject, { signal } = {}) => {
      record.asked.push(clone(subject));
      signal?.addEventListener('abort', () => { record.withdrawn += 1; }, { once: true });
      if ('answer' in spec) return spec.answer;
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
      controllers.set(value.$signal, controller);
      return controller.signal;
    }
    return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, revive(one)]));
  }

  /** Merge into htmx.config, as a page's own script would set it. */
  function configure(value, into = window.htmx.config) {
    for (const [key, one] of Object.entries(revive(value))) {
      if (one && typeof one === 'object' && !Array.isArray(one) && into[key] && typeof into[key] === 'object') configure(one, into[key]);
      else into[key] = one;
    }
  }

  const fill = (value, n) => typeof value === 'string' ? value.replaceAll('{n}', String(n)) : value;

  /** One page action. They are the whole vocabulary of page behaviour a case can ask for. */
  function perform(action, n) {
    if ('trigger' in action) window.htmx.trigger(find(action.at), action.trigger);
    else if ('ajax' in action) {
      const { method, path, ...context } = action.ajax;
      window.htmx.ajax(method, fill(path, n), context);
    } else if ('call' in action) find(action.at)[action.call]();
    else if ('set' in action) find(action.at)[action.set] = fill(action.value, n);
    else if ('remove' in action) find(action.remove).remove();
    else if ('api' in action) window.htmx.handrail[action.api](...revive(action.args ?? []));
    else throw new Error(`conformance: no action in ${JSON.stringify(action)}`);
  }

  /** Run actions in order. { "after": ms } runs the rest in a later task. */
  function run(actions, n = 0) {
    for (let i = 0; i < actions.length; i++) {
      if ('after' in actions[i]) {
        setTimeout(() => run(actions.slice(i + 1), n), actions[i].after);
        return;
      }
      perform(actions[i], n);
    }
  }

  for (const name of ['before:step', 'after:step', 'after:act', 'late']) {
    document.addEventListener(`htmx:handrail:${name}`, ({ type, detail }) => record.events.push({ type, detail: clone(detail) }));
  }
  if (setup.config) configure(setup.config);

  /** What the runner calls. Each takes and gives JSON. */
  window.handrailConformance = Object.freeze({
    run, configure,
    repeat(actions, times) {
      for (let n = 0; n < times; n++) run(actions, n);
    },
    /** Calls a member of htmx.handrail, or reads it if it isn't a function. With `name`, starts it and doesn't wait. */
    async call(member, args = [], name = null) {
      const api = window.htmx.handrail;
      const value = typeof api[member] === 'function' ? api[member](...revive(args)) : api[member];
      if (name === null) return clone(await value);
      pending.set(name, Promise.resolve(value));
      return undefined;
    },
    /** Calls a tool as a browser's agent would, through document.modelContext. */
    async execute(tool, input, name = null) {
      const value = Promise.resolve(document.modelContext.executeTool(tool, input)).then(text => JSON.parse(text));
      if (name === null) return value;
      pending.set(name, value);
      return undefined;
    },
    async settle(name) {
      if (!pending.has(name)) throw new Error(`conformance: nothing was started as ${name}`);
      return clone(await pending.get(name));
    },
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
    },
    pageshow(persisted) {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted }));
    },
    /** The focused element, as "#id", or its tag name if it has no id. */
    focus() {
      const el = document.activeElement;
      return el?.id ? `#${el.id}` : el?.localName ?? null;
    },
    record: () => clone(record)
  });
})();
