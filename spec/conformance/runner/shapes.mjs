// The vocabulary of the format handrail-conformance/1, as tables: which members a step, a page action, a function and
// a tag can have, and what each can be. check.mjs holds a case against them. A member whose name ends in `?` here can
// be left out. FORMAT.md and FUNCTIONS.md say what each means. The format grows only by addition, so a line can be
// added here, and none can change its meaning.

export const fail = (where, problem) => { throw new Error(`${where}: ${problem}`); };
export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Kinds of value: [test, what it must be]. */
const any = [value => value !== undefined, 'there'];
const text = [value => typeof value === 'string' && value !== '', 'a non-empty string'];
const textOrNull = [value => value === null || typeof value === 'string', 'a string or null'];
const count = [value => Number.isInteger(value) && value >= 0, 'a whole number, 0 or more'];
const yes = [value => value === true, 'true'];
const flag = [value => typeof value === 'boolean', 'true or false'];
const list = [Array.isArray, 'a list'];
const object = [isObject, 'an object'];
const oneOf = (...names) => [value => names.includes(value), `one of ${names.map(name => JSON.stringify(name)).join(', ')}`];
const regex = [value => {
  try {
    return typeof value === 'string' && Boolean(new RegExp(value, 'u'));
  } catch {
    return false;
  }
}, 'a regular expression, as a string'];
const texts = [value => [value].flat().length > 0 && [value].flat().every(text[0]), 'a non-empty string, or a list of them'];

/** Check an object against one line of a table. */
export function checkMembers(value, members, where) {
  if (!isObject(value)) fail(where, `must be an object, and is ${JSON.stringify(value)}`);
  for (const key of Object.keys(value)) {
    const name = [key, `${key}?`].find(one => Object.hasOwn(members, one)) ?? fail(where, `unknown member ${key}`);
    const [test, what] = members[name];
    if (!test(value[key])) fail(where, `${key} must be ${what}, and is ${JSON.stringify(value[key])}`);
  }
  for (const key of Object.keys(members)) if (!key.endsWith('?') && !(key in value)) fail(where, `${key} is missing`);
}

const VALUE = { 'expect?': any, 'expectAt?': object, 'capture?': object };
const WITHIN = { 'within?': count };
const STARTS = { 'async?': flag, 'as?': text, 'rejects?': yes, ...VALUE, ...WITHIN };
const AJAX = { method: text, path: text, 'target?': text, 'swap?': text, 'select?': text, 'source?': text, 'headers?': object };
export const HANDRAIL_EVENTS = ['before:step', 'after:step', 'after:act', 'late'].map(name => `htmx:handrail:${name}`);

/** Steps, by the member that names their kind. */
export const STEPS = {
  call: { call: text, 'args?': list, ...STARTS },
  execute: { execute: text, 'input?': any, 'signal?': object, ...STARTS },
  await: { await: text, 'rejects?': yes, ...VALUE, ...WITHIN },
  abort: { abort: text, ...WITHIN },
  person: { person: oneOf('click', 'focus', 'press', 'type'), 'at?': text, 'keys?': text, ...WITHIN },
  question: { question: count, ...VALUE, ...WITHIN },
  answer: { answer: any, ...WITHIN },
  release: { release: text, ...WITHIN },
  ajax: { ajax: object, 'async?': flag, 'as?': text, ...WITHIN },
  trigger: { trigger: text, at: text, ...WITHIN },
  pageshow: { pageshow: object, ...WITHIN },
  waitFor: { waitFor: oneOf(...HANDRAIL_EVENTS), 'count?': count, ...WITHIN },
  wait: { wait: count, ...WITHIN },
  settle: { settle: yes, ...WITHIN },
  look: { look: oneOf('server', 'recorded', 'focus', 'calls', 'tools'), 'until?': yes, ...VALUE, ...WITHIN },
  configure: { configure: object, ...WITHIN },
  actions: { actions: list, 'repeat?': count, ...WITHIN },
  unpublish: { unpublish: yes, ...WITHIN },
  register: { register: yes, ...WITHIN }
};

/** Page actions, by the member that names them. The last three need the event of a listener. */
export const ACTIONS = {
  trigger: { trigger: text, at: text },
  ajax: { ajax: object },
  call: { call: text, at: text },
  set: { set: text, at: text, value: any },
  attribute: { attribute: text, at: text, value: textOrNull },
  remove: { remove: text },
  api: { api: text, 'args?': list },
  after: { after: count },
  own: { own: oneOf('issueRequest', 'dropRequest') },
  cancel: { cancel: yes },
  stop: { stop: yes },
  edit: { edit: oneOf('ctx.request.method', 'ctx.request.action', 'ctx.request.body', 'ctx.confirm'), value: textOrNull }
};
export const NEEDS_EVENT = ['cancel', 'stop', 'edit'];

/** What a listener of `wiring` can listen for. */
export const EVENTS = ['animationend', 'animationstart', 'beforeinput', 'beforetoggle', 'blur', 'cancel', 'change', 'click', 'close', 'copy',
  'cut', 'dblclick', 'dragover', 'dragstart', 'drop', 'focus', 'focusin', 'focusout', 'formdata', 'fullscreenchange', 'hashchange', 'input', 'invalid', 'keydown',
  'keyup', 'mousedown', 'mousemove', 'mouseover', 'mouseup', 'paste', 'pointerdown', 'pointermove', 'pointerup', 'popstate', 'reset', 'scroll',
  'scrollend', 'submit', 'toggle', 'transitionend', 'wheel', 'page:event',
  ...['abort', 'after:process', 'after:request', 'after:settle', 'after:swap', 'before:request', 'before:response', 'before:swap',
    'config:request', 'confirm', 'error', 'finally:request', 'finally:swap', 'response:error'].map(name => `htmx:${name}`),
  ...HANDRAIL_EVENTS];
export const WIRE = { at: text, on: oneOf(...EVENTS), do: list };
export const STAND_IN = { 'taken?': list, 'wait?': flag, 'hold?': flag, 'absent?': flag, 'bare?': flag };
export const PAGESHOW = { 'persisted?': flag };
export const TEXT_PART = { repeat: count, 'from?': count, 'template?': text, 'each?': text };
export { AJAX };

/** How an allow rule ends, by itself or for what a `when` fits. */
const END = { 'returns?': any, 'throws?': yes, 'promise?': yes, 'after?': count, 'gate?': text };
export const FUNCTIONS = {
  allow: { $fn: text, 'log?': text, 'only?': oneOf('all', 'requests'), 'rules?': list, ...END },
  confirm: { $fn: text, 'answer?': any, 'throws?': yes, 'promise?': yes }
};
export const RULE = { when: object, ...END };
/** What a rule is shown (§10.4), so that a typo in a `when` can't make a rule that never fits. */
export const SHOWN = ['do', 'control', 'submitter', 'value', 'request', 'entries', 'sentence', 'via', 'tool'];

/** Tags in what a case gives: `args`, `input`, `config` and `configure`. */
export const GIVEN = {
  $number: { $number: text },
  $captured: { $captured: text },
  $text: { $text: any },
  $repeat: { $repeat: count, 'from?': count, of: any },
  $signal: { $signal: text, 'aborted?': yes },
  $fn: null // by FUNCTIONS
};

/** Tags in what a case expects. */
export const EXPECTED = {
  $absent: { $absent: yes },
  $any: { $any: yes },
  $match: { $match: regex },
  $lacks: { $lacks: texts },
  $length: { $length: count },
  $unordered: { $unordered: list },
  $ref: { $ref: [value => value === true || text[0](value), 'true or a name'] },
  $captured: { $captured: text }
};
