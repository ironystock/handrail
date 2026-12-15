// 95-invoke: a call of a named tool (§14.2, §14.3). It becomes the steps of an act, through startCall, so it shares the
// queue and every rule of §8 to §12. The tool is worked out again from the live page, and the input checked against that.

/** What a value must be for its property, or null when it is. Nothing else checks it: the browser doesn't (§21.1). */
function valueProblem(schema, value) {
  if (schema.type === 'array') {
    return Array.isArray(value) ? value.map(one => valueProblem(schema.items, one)).find(Boolean) ?? null : 'a list';
  }
  if (schema.type === 'number') return Number.isFinite(value) ? null : 'a number';
  if (typeof value !== schema.type) return schema.type === 'boolean' ? 'true or false' : 'a string';
  return schema.enum && !schema.enum.includes(value) ? 'one of the values its schema lists' : null;
}

/** The steps that run the tool, as { steps }, or an { error }. Every key is an own property: a field may be called __proto__. */
function stepsOf(tool, input) {
  if (!isObject(input)) return fail('bad-call', 'The input must be an object.');
  const { properties, required = [] } = tool.inputSchema;
  const has = key => Object.hasOwn(input, key) && input[key] !== undefined;
  for (const key of Object.keys(input).filter(has)) {
    if (!Object.hasOwn(properties, key)) return fail('bad-call', `${quote(key)} is not something ${tool.name} accepts.`);
    const wrong = valueProblem(properties[key], input[key]);
    if (wrong) return fail('bad-call', `${quote(key)} must be ${wrong}.`);
  }
  const missing = required.find(key => !has(key));
  if (missing) return fail('bad-call', `${tool.name} needs ${quote(missing)}.`);
  const inRows = tool.uses[0].control.row !== null; // then all are, and row is the row's name (§14.3)
  const uses = inRows ? tool.uses.filter(({ control }) => rowMatches(control.row, input.row, sameText)) : tool.uses;
  if (uses.length === 0) return fail('not-found', `No row of ${tool.name} matches ${quote(input.row)}.`, { near: [], closed: [] });
  if (uses.length > 1) {
    return fail('ambiguous', `${uses.length} rows of ${tool.name} match ${quote(input.row)}. Give the whole text of a cell that tells them apart.`,
      { count: uses.length, candidates: uses.slice(0, CANDIDATES_MAX).map(({ control }) => describeShort(control)) });
  }
  const [{ control, verb, fields }] = uses;
  const steps = [];
  for (const { name, controls } of fields.filter(({ name }) => has(name))) {
    const value = input[name];
    // Several checkboxes: each is ticked when its value is listed. Numbers are written as text.
    if (controls.length > 1) for (const box of controls) steps.push({ do: 'set', ref: refFor(box), value: value.includes(box.el.value) });
    else steps.push({ do: 'set', ref: refFor(controls[0]), value: typeof value === 'number' ? String(value) : value });
  }
  steps.push({ do: verb, ref: refFor(control) });
  return { steps };
}

/**
 * Run the named tool `name`. Resolves with an act result, or with `missing` when there is no such tool on the page now:
 * also when it has become hidden, so that it reads as one that never was (§10.1).
 */
function callTool(name, given, options, via, published, missing) {
  const tool = namedTools().get(name);
  if (!tool) return Promise.resolve(missing);
  const found = stepsOf(tool, given === undefined ? {} : copyOf(given));
  if (found.error) return Promise.resolve({ ok: false, ...found });
  return startCall({ steps: found.steps }, options, via, published, name);
}
