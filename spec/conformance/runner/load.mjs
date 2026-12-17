// Reading case files (format handrail-conformance/1), checking their shape, and expanding generated text.
import { readFileSync } from 'node:fs';
import { literalRef } from './match.mjs';

export const FORMAT = 'handrail-conformance/1';

const CASE_KEYS = ['name', 'sections', 'requires', 'config', 'page', 'templates', 'routes', 'scripts', 'tolerate', 'steps'];
const ROUTE_KEYS = ['status', 'type', 'headers', 'body', 'gate', 'hold', 'delay', 'hangUp'];
const SCRIPTS = ['wiring', 'model-context'];
/** Each step has exactly one of these. */
export const STEP_KINDS = ['call', 'execute', 'await', 'abort', 'person', 'question', 'answer', 'release', 'ajax', 'trigger',
  'pageshow', 'waitFor', 'wait', 'settle', 'look', 'configure', 'actions'];
const STEP_EXTRAS = ['args', 'as', 'async', 'input', 'at', 'keys', 'value', 'count', 'repeat', 'expect', 'expectAt', 'capture', 'within'];
const VALUED = ['call', 'execute', 'await', 'question', 'look'];

const fail = (where, problem) => { throw new Error(`${where}: ${problem}`); };

/** The cases in a file, checked. Throws on anything the format doesn't allow, so that a typo can't pass. */
export function loadCases(file) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  if (data?.format !== FORMAT) fail(String(file), `format must be "${FORMAT}"`);
  if (!Array.isArray(data.cases)) fail(String(file), 'cases must be a list');
  const names = new Set();
  return data.cases.map((one, i) => {
    const where = `${file} case ${i + 1}${one?.name ? ` (${one.name})` : ''}`;
    check(one, where);
    if (names.has(one.name)) fail(where, 'two cases have this name');
    names.add(one.name);
    return one;
  });
}

function check(one, where) {
  const unknown = Object.keys(one ?? {}).filter(key => !CASE_KEYS.includes(key));
  if (unknown.length) fail(where, `unknown members ${unknown.join(', ')}`);
  if (typeof one.name !== 'string' || !one.name) fail(where, 'name must be a string');
  if (!Array.isArray(one.sections) || !one.sections.every(s => /^§\d+(\.\d+)*$/u.test(s))) fail(where, 'sections must be a list like ["§9.6"]');
  if (!Array.isArray(one.requires) || !one.requires.every(r => typeof r === 'string')) fail(where, 'requires must be a list of strings');
  if (!Array.isArray(one.steps) || one.steps.length === 0) fail(where, 'steps must be a non-empty list');
  for (const [path, route] of Object.entries(one.routes ?? {})) {
    if (!path.startsWith('/') || path.startsWith('/conformance/')) fail(where, `route ${path} must start with / and not /conformance/`);
    const extra = Object.keys(route).filter(key => !ROUTE_KEYS.includes(key));
    if (extra.length) fail(where, `route ${path} has unknown members ${extra.join(', ')}`);
    if (route.hold !== undefined && !['response', 'body'].includes(route.hold)) fail(where, `route ${path}: hold is "response" or "body"`);
    if (route.hold !== undefined && !route.gate) fail(where, `route ${path}: hold needs a gate`);
  }
  for (const name of Object.keys(one.scripts ?? {})) if (!SCRIPTS.includes(name)) fail(where, `no shared script called ${name}`);
  one.steps.forEach((step, n) => {
    const at = `${where} step ${n + 1}`;
    const kinds = Object.keys(step).filter(key => STEP_KINDS.includes(key));
    if (kinds.length !== 1) fail(at, `a step has exactly one of ${STEP_KINDS.join(', ')}`);
    const extra = Object.keys(step).filter(key => !STEP_KINDS.includes(key) && !STEP_EXTRAS.includes(key));
    if (extra.length) fail(at, `unknown members ${extra.join(', ')}`);
    const hasValue = VALUED.includes(kinds[0]) && !step.async;
    if (!hasValue && ('expect' in step || 'expectAt' in step || 'capture' in step)) fail(at, 'this step has no value to expect or capture');
    if (step.async && !step.as) fail(at, 'async needs as');
    const literal = literalRef(step.expect, 'expect') ?? literalRef(step.expectAt, 'expectAt');
    if (literal) fail(at, `${literal} compares a ref literally; use { "$ref": … }`);
  });
}

/**
 * Text that a case can generate: a string, or a list of parts. A part is a string or { "repeat": N, "from": 0,
 * "template": text } or { …, "each": name of a template in the case }, with {n} replaced by from, from + 1, ….
 */
export function expand(text, templates = {}) {
  if (typeof text === 'string') return text;
  if (!Array.isArray(text)) throw new Error(`not text: ${JSON.stringify(text)?.slice(0, 80)}`);
  return text.map(part => {
    if (typeof part === 'string') return part;
    const template = part.each !== undefined ? templates[part.each] : part.template;
    if (typeof template !== 'string') throw new Error(`no template for ${JSON.stringify(part).slice(0, 80)}`);
    const from = part.from ?? 0;
    return Array.from({ length: part.repeat }, (_, i) => template.replaceAll('{n}', String(from + i))).join('');
  }).join('');
}

/** Splits a configuration into what JSON can hold, for the htmx-config meta tag, and the tagged values it can't. */
export function splitConfig(config) {
  const isTagged = value => value !== null && typeof value === 'object' && '$number' in value;
  const plain = {};
  const tagged = {};
  for (const [key, value] of Object.entries(config)) {
    if (isTagged(value)) tagged[key] = value;
    else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const [inner, innerTagged] = splitConfig(value);
      plain[key] = inner;
      if (Object.keys(innerTagged).length) tagged[key] = innerTagged;
    } else plain[key] = value;
  }
  return [plain, tagged];
}
