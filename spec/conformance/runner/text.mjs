// Values that a case generates: text from parts, lists from one entry, and configuration that JSON can't hold.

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

/**
 * Put values in place of the tags that the runner knows: { "$captured": name }, { "$text": Text } and
 * { "$repeat": N, "from": 0, "of": value }, which is a list with {n} replaced in every string of `of`, as in text. The
 * page revives the other tags.
 */
export function fillIn(value, captured, templates, n = null) {
  if (typeof value === 'string') return n === null ? value : value.replaceAll('{n}', String(n));
  if (Array.isArray(value)) return value.map(one => fillIn(one, captured, templates, n));
  if (value === null || typeof value !== 'object') return value;
  if ('$captured' in value) {
    if (!captured.has(value.$captured)) throw new Error(`nothing was captured as ${value.$captured}`);
    return captured.get(value.$captured);
  }
  if ('$text' in value) return expand(value.$text, templates);
  if ('$repeat' in value) {
    return Array.from({ length: value.$repeat }, (_, i) => fillIn(value.of, captured, templates, (value.from ?? 0) + i));
  }
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, fillIn(one, captured, templates, n)]));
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
