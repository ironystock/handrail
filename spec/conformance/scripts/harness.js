// The page side of the handrail conformance runner (format handrail-conformance/1): how the runner reaches the page.
// Every case page loads it after htmx, functions.js and actions.js, and before the client under test. It holds no case
// of its own: what a case configures comes in as data, in this script tag's data-setup, or as JSON from the runner.
// Nothing here evaluates code that came from a case.
(() => {
  'use strict';
  const shared = window.handrailConformance;
  const { clone, revive, kept } = shared;
  const setup = JSON.parse(document.currentScript?.dataset.setup || '{}');
  /** Calls started and not waited for, by the case's names: { promise, state, error, isAwaited }. */
  const started = new Map();
  /** What the last publish gave to take its tools back. */
  let unpublish = null;

  /** Merge into htmx.config, as a page's own script would set it. */
  function configure(value, into = window.htmx.config) {
    for (const [key, one] of Object.entries(revive(value))) {
      if (one && typeof one === 'object' && !Array.isArray(one) && into[key] && typeof into[key] === 'object') configure(one, into[key]);
      else into[key] = one;
    }
  }

  for (const name of ['before:step', 'after:step', 'after:act', 'late']) {
    document.addEventListener(`htmx:handrail:${name}`, ({ type, detail }) => kept.events.push({ type, detail: clone(detail) }));
  }
  if (setup.config) configure(setup.config);

  function start(name, promise) {
    const one = { promise, state: 'pending', error: null, isAwaited: false };
    promise.then(() => { one.state = 'resolved'; }, error => Object.assign(one, { state: 'rejected', error }));
    started.set(name, one);
  }

  /** What a promise gives, or with `rejects`, the name and message of the error it must reject with. */
  async function outcome(promise, rejects) {
    if (!rejects) return clone(await promise);
    let value;
    try {
      value = await promise;
    } catch (error) {
      return { name: error?.name ?? null, message: error?.message ?? null };
    }
    throw new Error(`conformance: it should have rejected, and gave ${JSON.stringify(clone(value)) ?? 'nothing'}`);
  }

  function standIn() {
    if (!window.standIn) throw new Error('conformance: the case doesn\'t load model-context');
    return window.standIn;
  }

  /** What the runner calls. Each takes and gives JSON. The options are { name, rejects }: with `name`, don't wait. */
  Object.assign(shared, {
    configure,
    /** Calls a member of htmx.handrail, or reads it if it isn't a function. One that throws at once hasn't rejected. */
    async call(member, args = [], { name = null, rejects = false } = {}) {
      const api = window.htmx.handrail;
      const value = typeof api[member] === 'function' ? api[member](...revive(args)) : api[member];
      const promise = Promise.resolve(value).then(given => {
        if (member === 'publish' && typeof given?.unpublish === 'function') unpublish = () => given.unpublish();
        return given;
      });
      if (name === null) return outcome(promise, rejects);
      start(name, promise);
      return undefined;
    },
    /** Calls a tool as a browser's agent would, through document.modelContext. */
    async execute(tool, input, { name = null, rejects = false, signal } = {}) {
      const promise = Promise.resolve(document.modelContext.executeTool(tool, revive(input), signal && { signal: revive(signal) }))
        .then(text => JSON.parse(text));
      if (name === null) return outcome(promise, rejects);
      start(name, promise);
      return undefined;
    },
    async settle(name, rejects) {
      const one = started.get(name);
      if (!one) throw new Error(`conformance: nothing was started as ${name}`);
      one.isAwaited = true;
      return outcome(one.promise, rejects);
    },
    /** Each started call, and whether it is pending, resolved or rejected. */
    calls: () => Object.fromEntries([...started].map(([name, { state }]) => [name, state])),
    /** Calls that rejected, and that the case never waited for. */
    unheard: () => [...started].filter(([, one]) => one.state === 'rejected' && !one.isAwaited)
      .map(([name, { error }]) => `threw: ${error?.message ?? error}, in the call started as ${name}`),
    /** What the stand-in has: its tools as they were registered, and how often it was asked. */
    tools() {
      const { tools, registered, waited } = standIn();
      return clone({ registered, waited: waited.length, tools: [...tools.values()]
        .map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })) });
    },
    register: () => standIn().release(),
    async unpublish() {
      if (!unpublish) throw new Error('conformance: no publish has given an unpublish yet');
      await unpublish();
    },
    pageshow(persisted) {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted }));
    },
    /** The focused element, as "#id", or its tag name if it has no id. */
    focus() {
      const el = document.activeElement;
      return el?.id ? `#${el.id}` : el?.localName ?? null;
    }
  });
  Object.freeze(shared);
})();
