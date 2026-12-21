// The page actions of a handrail conformance case (format handrail-conformance/1, FUNCTIONS.md): the whole vocabulary
// of page behaviour that a case can ask for, for wiring.js's listeners and the runner's `actions` step. Every case page
// loads it after functions.js and before harness.js. Nothing here evaluates code that came from a case.
(() => {
  'use strict';
  const { revive } = window.handrailConformance;
  /** The details of the htmx:confirm events that a listener of the case cancelled, until the case answers them. */
  const own = [];

  function find(selector) {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`conformance: nothing on the page matches ${selector}`);
    return el;
  }

  const fill = (value, n) => typeof value === 'string' ? value.replaceAll('{n}', String(n)) : value;

  /** An attribute or property that would hold code. No case may set one. */
  function plain(name) {
    if (/^(on|(data-)?hx-on)/iu.test(name)) throw new Error(`conformance: ${name} would hold code`);
    return name;
  }

  /** What a listener can change in its event's detail. */
  const edits = {
    'ctx.request.method': ({ ctx }, value) => { ctx.request.method = value; },
    'ctx.request.action': ({ ctx }, value) => { ctx.request.action = value; },
    'ctx.request.body': ({ ctx }, value) => { ctx.request.body = value; },
    'ctx.confirm': ({ ctx }, value) => { ctx.confirm = value; }
  };

  function cancel(event) {
    if (!event.cancelable) throw new Error(`conformance: this ${event.type} event can't be cancelled`);
    event.preventDefault();
    if (event.type === 'htmx:confirm') own.push(event.detail);
  }

  function edit(event, path, value) {
    if (!Object.hasOwn(edits, path)) throw new Error(`conformance: ${path} can't be edited`);
    if (!event.detail?.ctx?.request) throw new Error(`conformance: a ${event.type} event has no request`);
    edits[path](event.detail, value);
  }

  /** Answer the page's own question: the latest htmx:confirm that was cancelled and not answered. */
  function answerOwn(how) {
    const detail = own.pop();
    if (!detail) throw new Error('conformance: no cancelled htmx:confirm waits for an answer');
    if (how === 'issueRequest') detail.issueRequest();
    else if (how === 'dropRequest') detail.dropRequest();
    else throw new Error(`conformance: no answer called ${how}`);
  }

  /** One page action. `event` is what a listener was called with, or null. */
  function perform(action, n, event) {
    if ('trigger' in action) window.htmx.trigger(find(action.at), action.trigger);
    else if ('ajax' in action) {
      const { method, path, ...context } = action.ajax;
      window.htmx.ajax(method, fill(path, n), context);
    } else if ('call' in action) find(action.at)[action.call]();
    else if ('set' in action) find(action.at)[plain(action.set)] = fill(action.value, n);
    else if ('attribute' in action) {
      if (action.value === null) find(action.at).removeAttribute(plain(action.attribute));
      else find(action.at).setAttribute(plain(action.attribute), fill(action.value, n));
    } else if ('remove' in action) find(action.remove).remove();
    else if ('api' in action) window.htmx.handrail[action.api](...revive(action.args ?? []));
    else if ('own' in action) answerOwn(action.own);
    else if (!event) throw new Error(`conformance: no event for ${JSON.stringify(action)}`);
    else if ('cancel' in action) cancel(event);
    else if ('stop' in action) event.stopPropagation();
    else if ('edit' in action) edit(event, action.edit, action.value);
    else throw new Error(`conformance: no action in ${JSON.stringify(action)}`);
  }

  /** Run actions in order. { "after": ms } runs the rest in a later task. */
  function run(actions, n = 0, event = null) {
    for (let i = 0; i < actions.length; i++) {
      if ('after' in actions[i]) {
        setTimeout(() => run(actions.slice(i + 1), n, event), actions[i].after);
        return;
      }
      perform(actions[i], n, event);
    }
  }

  Object.assign(window.handrailConformance, {
    run,
    repeat(actions, times) {
      for (let n = 0; n < times; n++) run(actions, n);
    }
  });
})();
