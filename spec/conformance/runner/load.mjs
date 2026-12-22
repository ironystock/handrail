// Reading case files (format handrail-conformance/1) and checking their shape.
import { readFileSync } from 'node:fs';
import { NUMBERS, checkGiven, checkScripts, checkStep, checkText } from './check.mjs';
import { fail } from './shapes.mjs';

export const FORMAT = 'handrail-conformance/1';

const CASE_KEYS = ['name', 'sections', 'requires', 'config', 'page', 'templates', 'routes', 'scripts', 'tolerate', 'steps'];
const ROUTE_KEYS = ['status', 'type', 'headers', 'body', 'gate', 'hold', 'delay', 'hangUp'];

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
    checkText(route.body ?? '', `${where} route ${path}`, one.templates);
  }
  checkText(one.page ?? '', `${where} page`, one.templates);
  if (typeof one.config !== 'string') checkGiven(one.config, `${where} config`, one.templates, NUMBERS);
  checkScripts(one.scripts ?? {}, where, one.templates);
  one.steps.forEach((step, n) => checkStep(step, `${where} step ${n + 1}`, one));
}
