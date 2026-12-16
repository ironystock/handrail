// 94-shape: the shape of a call, checked before any step runs, and its limits (§7.3).

const STEPS_MAX = 50;
const VALUE_MAX = 10000;
const VALUES_MAX = 1000;

const VERB_NAMES = ['press', 'set', 'open', 'close', 'follow', 'submit', 'expect'];
const STATES = ['present', 'absent', 'enabled', 'disabled', 'open', 'closed', 'filled', 'empty'];
const NAMES = ['ref', 'label', 'row', 'section', 'kind'];

const extraKey = (object, known) => Object.keys(object).find(key => !known.includes(key));

/** What is wrong with a call's shape: { text, step?, code? }, or null. Every step is checked before any runs (§7.3). */
function shapeProblem(input) {
  if (!isObject(input)) return { text: 'The input must be an object with steps.' };
  const extra = extraKey(input, ['steps']);
  if (extra) return { text: `${quote(extra)} is not something act accepts.` };
  const { steps } = input;
  if (!Array.isArray(steps) || steps.length === 0) return { text: 'steps must be a list of at least one step.' };
  if (steps.length > STEPS_MAX) return { text: `A call takes at most ${STEPS_MAX} steps.` };
  for (const [i, step] of steps.entries()) {
    const text = stepProblem(step);
    if (text) return { text: `Step ${i + 1}: ${text}`, step: i + 1 };
    const values = ['set', 'expect'].includes(step.do) && step.value !== undefined ? [step.value].flat() : [];
    const over = values.length > VALUES_MAX ? `${VALUES_MAX} entries` : values.some(one => one.length > VALUE_MAX) ? `${VALUE_MAX} characters` : null;
    if (over) return { code: 'invalid', text: `Step ${i + 1}: value has more than ${over}.`, step: i + 1 };
  }
  return null;
}

function stepProblem(step) {
  if (!isObject(step)) return 'it must be an object.';
  const extra = extraKey(step, ['do', ...NAMES, 'value', 'state']);
  if (extra) return `${quote(extra)} is not something a step accepts.`;
  const { do: verb, ref, label, value, state } = step;
  if (!VERB_NAMES.includes(verb)) return `do must be one of ${VERB_NAMES.join(', ')}.`;
  const wrong = NAMES.find(name => step[name] !== undefined && !isName(step[name]));
  if (wrong) return `${wrong} must be a string of at most ${INPUT_MAX} characters.`;
  if (ref === undefined && label === undefined) return 'name the control with ref or label.';
  if (ref !== undefined && !REF.test(ref)) return `${quote(ref)} is not a ref. Use label to name a control by its text.`;
  if (ref !== undefined && NAMES.some(name => name !== 'ref' && step[name] !== undefined)) {
    return 'give either ref or label, row, section and kind, not both.';
  }
  const isText = typeof value === 'string' || typeof value === 'boolean'
    || (Array.isArray(value) && value.every(one => typeof one === 'string'));
  if (value !== undefined && !isText) return 'value must be a string, true or false, or a list of strings.';
  if (verb === 'expect' && [value].flat().some(isLong)) return `value has more than ${INPUT_MAX} characters.`;
  if (verb === 'set' && value === undefined) return 'set needs a value.';
  if (value !== undefined && !['set', 'expect'].includes(verb)) return `${verb} takes no value.`;
  if (state !== undefined && !STATES.includes(state)) return `state must be one of ${STATES.join(', ')}.`;
  if (state !== undefined && verb !== 'expect') return `${verb} takes no state.`;
  if (state === 'absent' && value !== undefined) return 'absent can\'t have a value.';
  return null;
}
