// Holding a case's steps and scripts against the vocabulary (shapes.mjs), before anything runs. Whatever the format
// doesn't define is an error, so that neither a typo nor vocabulary newer than this runner can pass.
import { literalRef } from './match.mjs';
import { ACTIONS, AJAX, EXPECTED, FUNCTIONS, GIVEN, NEEDS_EVENT, PAGESHOW, RULE, SHOWN, STAND_IN, STEPS,
  TEXT_PART, WIRE, checkMembers, fail, isObject } from './shapes.mjs';
import { expand } from './text.mjs';

/** The tag an object is, by its member that starts with `$`, or undefined. */
function tagOf(value, tags, where) {
  const tag = Object.keys(value).find(key => key.startsWith('$'));
  if (tag !== undefined && !Object.hasOwn(tags, tag)) fail(where, `no tag called ${tag} here; ${Object.keys(tags).join(', ') || 'none'} can be`);
  return tag;
}

function checkEnd(how, where) {
  if (how.throws && 'returns' in how) fail(where, 'throws and returns exclude each other');
  if (['promise', 'after', 'gate'].filter(key => key in how).length > 1) fail(where, 'promise, after and gate exclude each other');
}

function checkFunction(spec, where) {
  if (!Object.hasOwn(FUNCTIONS, spec.$fn)) fail(where, `no function called ${spec.$fn}; there are ${Object.keys(FUNCTIONS).join(', ')}`);
  checkMembers(spec, FUNCTIONS[spec.$fn], where);
  if (spec.throws && 'answer' in spec) fail(where, 'throws and answer exclude each other');
  if (spec.$fn === 'confirm' && spec.promise && !spec.throws && !('answer' in spec)) fail(where, 'promise needs answer or throws');
  checkEnd(spec, where);
  for (const [i, rule] of (spec.rules ?? []).entries()) {
    const at = `${where} rules[${i}]`;
    checkMembers(rule, RULE, at);
    checkEnd(rule, at);
    const unknown = Object.keys(rule.when).find(key => !SHOWN.includes(key));
    if (unknown) fail(at, `a rule is shown no ${unknown}; when can name ${SHOWN.join(', ')}`);
    checkGiven(rule.when, `${at} when`, {}, {}); // no tags
  }
}

/** What a case gives to a call. `tags` are the ones that can be used there. */
export function checkGiven(value, where, templates, tags = GIVEN) {
  if (value === null || typeof value !== 'object') return;
  if (isObject(value)) {
    const tag = tagOf(value, tags, where);
    if (tag === '$fn') return checkFunction(value, where);
    if (tag) checkMembers(value, tags[tag], where);
    if (tag === '$text') return void checkText(value.$text, where, templates);
  }
  for (const [key, one] of Object.entries(value)) checkGiven(one, `${where}.${key}`, templates, tags);
}

export function checkText(text, where, templates) {
  if (Array.isArray(text)) for (const part of text) if (typeof part !== 'string') checkMembers(part, TEXT_PART, where);
  try {
    expand(text, templates);
  } catch (error) {
    fail(where, error.message);
  }
}

function checkExpected(value, where) {
  if (value === null || typeof value !== 'object') return;
  const tag = isObject(value) ? tagOf(value, EXPECTED, where) : undefined;
  if (tag) checkMembers(value, EXPECTED[tag], where);
  for (const [key, one] of Object.entries(value)) checkExpected(one, `${where}.${key}`);
}

const only = (...names) => Object.fromEntries(names.map(name => [name, GIVEN[name]]));
export const NUMBERS = only('$number');
const ON_THE_PAGE = only('$number', '$signal', '$fn');

/** `isListener` is true for the actions of a listener, which have its event, and run before anything can be captured. */
function checkActions(actions, where, templates, isListener) {
  let isLater = false;
  for (const [i, action] of actions.entries()) {
    const at = `${where}[${i}]`;
    if (!isObject(action)) fail(at, 'an action is an object');
    const kind = Object.keys(action).find(key => Object.hasOwn(ACTIONS, key)) ?? fail(at, `no action in ${JSON.stringify(action)}`);
    checkMembers(action, ACTIONS[kind], at);
    if (kind === 'ajax') checkMembers(action.ajax, AJAX, `${at}.ajax`);
    if (kind === 'api') checkGiven(action.args ?? [], `${at}.args`, templates, isListener ? ON_THE_PAGE : GIVEN);
    if (['set', 'attribute'].includes(kind) && /^(on|(data-)?hx-on)/iu.test(action[kind])) fail(at, `${action[kind]} would hold code`);
    if (kind === 'edit' && action.value === null && action.edit !== 'ctx.confirm') fail(at, `${action.edit} can't be null`);
    if (NEEDS_EVENT.includes(kind) && !isListener) fail(at, `${kind} needs an event, so it can only be in a listener of wiring`);
    if (isLater && ['cancel', 'stop'].includes(kind)) fail(at, `${kind} does nothing after an "after"`);
    if (kind === 'after') isLater = true;
  }
}

export function checkScripts(scripts, where, templates) {
  for (const [name, setup] of Object.entries(scripts)) {
    const at = `${where} scripts.${name}`;
    if (name === 'model-context') checkMembers(setup, STAND_IN, at);
    else if (name !== 'wiring') fail(where, `no shared script called ${name}`);
    else {
      if (!Array.isArray(setup)) fail(at, 'must be a list');
      for (const [i, wire] of setup.entries()) {
        checkMembers(wire, WIRE, `${at}[${i}]`);
        checkActions(wire.do, `${at}[${i}].do`, templates, true);
      }
    }
  }
}

/** Whether a route or a function of the case waits at this gate. */
const hasGate = ({ routes, scripts, steps }, name) => JSON.stringify([routes, scripts, steps]).includes(`"gate":${JSON.stringify(name)}`);

export function checkStep(step, at, one) {
  if (!isObject(step)) fail(at, 'a step is an object');
  const kinds = Object.keys(step).filter(key => Object.hasOwn(STEPS, key));
  if (kinds.length !== 1) fail(at, `a step has exactly one of ${Object.keys(STEPS).join(', ')}`);
  const [kind] = kinds;
  checkMembers(step, STEPS[kind], at);
  const asks = 'expect' in step || 'expectAt' in step;
  if (step.async && (asks || 'capture' in step)) fail(at, 'this step has no value to expect or capture');
  if (step.async && kind !== 'ajax' && !step.as) fail(at, 'async needs as');
  if (step.async && step.rejects) fail(at, 'an async call rejects later; put rejects on its await');
  if (step.until && !asks) fail(at, 'until needs expect or expectAt');
  checkGiven(step.args, `${at} args`, one.templates);
  checkGiven(step.input, `${at} input`, one.templates);
  if (kind === 'configure') checkGiven(step.configure, `${at} configure`, one.templates, NUMBERS);
  if (kind === 'ajax') checkMembers(step.ajax, AJAX, `${at} ajax`);
  if (kind === 'pageshow') checkMembers(step.pageshow, PAGESHOW, `${at} pageshow`);
  if (kind === 'actions') checkActions(step.actions, `${at} actions`, one.templates, false);
  if ('signal' in step) checkMembers(step.signal, GIVEN.$signal, `${at} signal`);
  if (kind === 'release' && !hasGate(one, step.release)) fail(at, `no route or function has a gate called ${step.release}`);
  const standIn = one.scripts?.['model-context'];
  if ((['execute', 'unpublish', 'register'].includes(kind) || step.look === 'tools') && !standIn) fail(at, 'this step needs the script model-context');
  if (kind === 'register' && !standIn.hold) fail(at, 'register needs a model-context with hold');
  checkExpected(step.expect, `${at} expect`);
  for (const [path, expected] of Object.entries(step.expectAt ?? {})) checkExpected(expected, `${at} expectAt ${path}`);
  const literal = literalRef(step.expect, 'expect') ?? literalRef(step.expectAt, 'expectAt');
  if (literal) fail(at, `${literal} compares a ref literally; use { "$ref": … }`);
}
