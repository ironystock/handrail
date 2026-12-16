// 95-invoke: a call of a named tool (§14.2, §14.3). It becomes the steps of an act, through startCall, so it shares the
// queue and every rule of §8 to §12. The tool is worked out again from the live page when the call begins, not when it
// arrives, and the input checked against that: a call that waited in the queue meets the page as it is then.

/** What a value must be for its property, or null when it is. Nothing else checks it: the browser doesn't (§21.1). */
function valueProblem(schema, value) {
  if (schema.type === 'array') {
    if (!Array.isArray(value)) return 'a list';
    if ([...value.keys()].some(i => !(i in value))) return 'a list without gaps';
    return value.map(one => valueProblem(schema.items, one)).find(Boolean) ?? null;
  }
  if (schema.type === 'number') return Number.isFinite(value) ? null : 'a number';
  if (typeof value !== schema.type) return schema.type === 'boolean' ? 'true or false' : 'a string';
  return schema.enum && !schema.enum.includes(value) ? 'one of the values its schema lists' : null;
}

/**
 * What is wrong with a named call's input that no page could put right, as { code?, text }, or null. Checked when the
 * call arrives, as act checks its steps, and with act's limits on values (§7.3).
 */
function inputProblem(input) {
  if (!isObject(input)) return { text: 'The input must be an object.' };
  for (const [key, value] of Object.entries(input)) {
    const over = Array.isArray(value) && value.length > VALUES_MAX ? `${VALUES_MAX} entries`
      : [value].flat().some(one => typeof one === 'string' && one.length > VALUE_MAX) ? `${VALUE_MAX} characters` : null;
    if (over) return { code: 'invalid', text: `${quote(key)} has more than ${over}.` };
  }
  return null;
}

/** The steps that run the tool, as { steps, form }, or an { error }. Every key is an own property: a field may be called __proto__. */
function stepsOf(tool, input) {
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
  if (inRows && isLong(input.row)) return fail('bad-call', `row must be a string of at most ${INPUT_MAX} characters.`);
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
  const ref = refFor(control);
  steps.push({ do: verb, ref });
  return { steps, form: verb === 'submit' ? ref : null };
}

/**
 * Run the named tool `name`. Resolves with an act result, or with the error `missing` when there is no such tool on the
 * page when the call begins: also when it has become hidden, so that it reads as one that never was (§10.1).
 */
function callTool(name, given, options, via, published, missing) {
  return startCall(given === undefined ? {} : given, options, via, published, { name, missing });
}

/**
 * For runNext: give the call its steps from the page now, or the result it ends with. As for act, `busy` comes before
 * the tool is looked up, so nothing about it is told while a person is being asked (§10.5). The steps aren't held to
 * STEPS_MAX: their number comes from the form, and the input has been held to act's limits.
 */
function beginNamed(call) {
  if (isAsking()) return resultOf(call, { error: busy() });
  const tool = namedTools().get(call.tool);
  if (!tool) return { ok: false, error: call.named.missing };
  const found = stepsOf(tool, call.named.input);
  if (found.error) return { ok: false, ...found };
  Object.assign(call, { steps: found.steps, toolForm: found.form });
  return null;
}

/** A field that a named call sets must still be one of its tool's form: a page script may have moved it (§14.2). */
function whyNotInTool({ call, control }) {
  if (call.toolForm == null) return null;
  const found = resolveRef(call.toolForm, control.page);
  if (!found.error && control.els.every(el => formOf(el) === found.control.el)) return null;
  return fail('changed', `${nameOf(control)} is no longer a field of ${call.tool}. Look at the page again.`, { control: describe(control) });
}
