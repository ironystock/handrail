// Matching a value against what a case expects (README "Matching"), and reading values by path.
import { isDeepStrictEqual } from 'node:util';

/** §5.5: `h`, a number, a hyphen and four characters. The four are random, so a ref is never written in a case. */
export const REF = /^h[0-9]+-.{4}$/u;

const TAGS = ['$ref', '$captured', '$absent', '$any', '$match', '$unordered', '$length', '$lacks'];
const tagOf = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  ? TAGS.find(tag => tag in value) : undefined;

/**
 * Read `path` in `value`. Segments are separated by dots: a name or an index reads one member, `*` reads the rest of
 * the path in every element of an array, and `N:` or `N:M` slices an array. An empty path is the value itself.
 */
export function at(value, path) {
  const segments = path === '' ? [] : path.split('.');
  const walk = (now, i) => {
    if (i === segments.length) return now;
    const segment = segments[i];
    if (segment === '*') return Array.isArray(now) ? now.map(one => walk(one, i + 1)) : undefined;
    const slice = /^(\d+):(\d*)$/.exec(segment);
    if (slice) return Array.isArray(now) ? walk(now.slice(Number(slice[1]), slice[2] === '' ? undefined : Number(slice[2])), i + 1) : undefined;
    return walk(now === null || now === undefined ? undefined : now[segment], i + 1);
  };
  return walk(value, 0);
}

const show = value => {
  const text = JSON.stringify(value);
  return text === undefined ? 'nothing' : text.length > 200 ? `${text.slice(0, 200)}…` : text;
};

/** Where `text` is in a value: in a string, a number, a boolean or a member's name, at any depth. Null if nowhere. */
function placeOf(value, text, where) {
  if (value === null || typeof value !== 'object') return String(value).includes(text) ? where : null;
  for (const [key, one] of Object.entries(value)) {
    const at = Array.isArray(value) ? `${where}[${key}]` : `${where}.${key}`;
    if (!Array.isArray(value) && key.includes(text)) return at;
    const found = placeOf(one, text, at);
    if (found) return found;
  }
  return null;
}

/**
 * The first difference between `actual` and `expected`, as a sentence, or null. Objects match as a subset, because a
 * caller ignores members it doesn't know (spec §3.2); arrays match element by element and have the same length.
 * `captured` holds values taken earlier, refs among them; a { "$ref": name } seen first captures into it.
 */
export function differs(actual, expected, captured, where = 'the value') {
  const tag = tagOf(expected);
  if (tag === '$absent') return actual === undefined ? null : `${where} should be absent, and is ${show(actual)}`;
  if (actual === undefined && tag !== '$any') return `${where} is missing; expected ${show(expected)}`;
  if (tag === '$any') return actual === undefined ? `${where} is missing` : null;
  if (tag === '$ref') {
    if (typeof actual !== 'string' || !REF.test(actual)) return `${where} should be a ref, and is ${show(actual)}`;
    if (expected.$ref === true) return null;
    if (!captured.has(expected.$ref)) {
      captured.set(expected.$ref, actual);
      return null;
    }
    return captured.get(expected.$ref) === actual ? null : `${where} should be the ref captured as ${expected.$ref}`;
  }
  if (tag === '$captured') {
    if (!captured.has(expected.$captured)) return `nothing was captured as ${expected.$captured}`;
    return isDeepStrictEqual(actual, captured.get(expected.$captured)) ? null
      : `${where} should equal what was captured as ${expected.$captured}, and is ${show(actual)}`;
  }
  if (tag === '$match') {
    return typeof actual === 'string' && new RegExp(expected.$match, 'u').test(actual) ? null
      : `${where} should match /${expected.$match}/, and is ${show(actual)}`;
  }
  if (tag === '$length') {
    return Array.isArray(actual) && actual.length === expected.$length ? null
      : `${where} should have ${expected.$length} entries, and is ${Array.isArray(actual) ? `${actual.length} long` : show(actual)}`;
  }
  if (tag === '$lacks') {
    for (const text of [expected.$lacks].flat()) {
      const place = placeOf(actual, text, where);
      if (place) return `${place} has ${show(text)}, which should be nowhere in ${where}`;
    }
    return null;
  }
  if (tag === '$unordered') return unordered(actual, expected.$unordered, captured, where);
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      return `${where} should have ${expected.length} entries, and is ${show(actual)}`;
    }
    for (let i = 0; i < expected.length; i++) {
      const found = differs(actual[i], expected[i], captured, `${where}[${i}]`);
      if (found) return found;
    }
    return null;
  }
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) return `${where} should be an object, and is ${show(actual)}`;
    for (const [key, one] of Object.entries(expected)) {
      const found = differs(actual[key], one, captured, `${where}.${key}`);
      if (found) return found;
    }
    return null;
  }
  return Object.is(actual, expected) ? null : `${where} should be ${show(expected)}, and is ${show(actual)}`;
}

/** Each expected entry matches a different actual one, in any order. Captures are kept only from the match found. */
function unordered(actual, expected, captured, where) {
  if (!Array.isArray(actual) || actual.length !== expected.length) {
    return `${where} should have ${expected.length} entries in any order, and is ${show(actual)}`;
  }
  const used = new Set();
  for (const one of expected) {
    const i = actual.findIndex((candidate, n) => !used.has(n) && differs(candidate, one, new Map(captured)) === null);
    if (i === -1) return `${where} has no entry that matches ${show(one)}, in ${show(actual)}`;
    used.add(i);
    differs(actual[i], one, captured);
  }
  return null;
}

/** A case must not compare a ref literally: the random part differs in every document. */
export function literalRef(expected, where = 'expect') {
  if (typeof expected === 'string') return REF.test(expected) ? where : null;
  if (expected === null || typeof expected !== 'object') return null;
  for (const [key, one] of Object.entries(expected)) {
    const found = literalRef(one, `${where}.${key}`);
    if (found) return found;
  }
  return null;
}
