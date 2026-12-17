// Running one step of a case (README "Steps"). The page side is harness.js, reached as window.handrailConformance.
import { at, differs } from './match.mjs';
import { SETTLE } from './server.mjs';

const WITHIN = 20000;

/** Put captured values in place of { "$captured": name }. Other tags are left for the page to revive. */
function fillIn(value, captured) {
  if (Array.isArray(value)) return value.map(one => fillIn(one, captured));
  if (value === null || typeof value !== 'object') return value;
  if ('$captured' in value) {
    if (!captured.has(value.$captured)) throw new Error(`nothing was captured as ${value.$captured}`);
    return captured.get(value.$captured);
  }
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, fillIn(one, captured)]));
}

const until = (page, predicate, arg) => page.waitForFunction(predicate, arg, { timeout: 0, polling: 10 });

/** Each kind of step: does it, and gives its value, if it has one. */
const KINDS = {
  call: ({ page, step, captured }) => page.evaluate(([member, args, name]) => window.handrailConformance.call(member, args, name),
    [step.call, fillIn(step.args ?? [], captured), step.async ? step.as : null]),
  execute: ({ page, step, captured }) => page.evaluate(([tool, input, name]) => window.handrailConformance.execute(tool, input, name),
    [step.execute, fillIn(step.input, captured), step.async ? step.as : null]),
  await: ({ page, step }) => page.evaluate(name => window.handrailConformance.settle(name), step.await),
  abort: ({ page, step }) => page.evaluate(name => window.handrailConformance.abort(name), step.abort),
  async person({ page, step }) {
    if (step.person === 'click') await page.click(step.at);
    else if (step.person === 'focus') await page.focus(step.at);
    else if (step.person === 'press') await (step.at ? page.press(step.at, step.keys) : page.keyboard.press(step.keys));
    else if (step.person === 'type') await page.keyboard.type(step.keys);
    else throw new Error(`no person action called ${step.person}`);
  },
  async question({ page, step }) {
    await until(page, n => window.handrailConformance.record().asked.length >= n, step.question);
    return page.evaluate(n => window.handrailConformance.record().asked[n - 1], step.question);
  },
  answer: async ({ page, step }) => { await until(page, yes => window.handrailConformance.answer(yes), step.answer); },
  release: ({ server, step }) => { server.release(step.release); },
  ajax: ({ page, step }) => page.evaluate(([{ method, path, ...context }, isAsync]) => {
    const done = window.htmx.ajax(method, path, context);
    return isAsync ? undefined : done.then(() => undefined);
  }, [step.ajax, Boolean(step.async)]),
  trigger: ({ page, step }) => page.evaluate(([type, selector]) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`nothing on the page matches ${selector}`);
    window.htmx.trigger(el, type);
  }, [step.trigger, step.at]),
  pageshow: ({ page, step }) => page.evaluate(persisted => window.handrailConformance.pageshow(persisted), Boolean(step.pageshow.persisted)),
  waitFor: ({ page, step }) => until(page, ([type, count]) =>
    window.handrailConformance.record().events.filter(event => event.type === type).length >= count, [step.waitFor, step.count ?? 1]),
  wait: ({ step }) => new Promise(done => setTimeout(done, step.wait)),
  settle: ({ page }) => page.evaluate(path => fetch(path, { method: 'POST' }).then(() => undefined), SETTLE),
  look({ page, step, now }) {
    if (step.look === 'server') return structuredClone(now.log);
    if (step.look === 'recorded') return page.evaluate(() => window.handrailConformance.record());
    if (step.look === 'focus') return page.evaluate(() => window.handrailConformance.focus());
    throw new Error(`nothing to look at called ${step.look}`);
  },
  configure: ({ page, step }) => page.evaluate(value => window.handrailConformance.configure(value), step.configure),
  actions: ({ page, step }) => page.evaluate(([actions, times]) => window.handrailConformance.repeat(actions, times),
    [step.actions, step.repeat ?? 1])
};

/** Runs a step and checks what it expects. Throws with a sentence that names the step. */
export async function runStep(context, n) {
  const { step, captured } = context;
  const kind = Object.keys(KINDS).find(key => key in step);
  const where = `step ${n} (${kind})`;
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${where} didn't finish within ${step.within ?? WITHIN} ms`)), step.within ?? WITHIN);
  });
  const doing = Promise.resolve().then(() => KINDS[kind](context));
  doing.catch(() => {}); // if time runs out first, closing the page ends it later
  let value;
  try {
    value = await Promise.race([doing, late]);
  } finally {
    clearTimeout(timer);
  }
  const problems = [];
  if ('expect' in step) problems.push(differs(value, step.expect, captured, 'the value'));
  for (const [path, expected] of Object.entries(step.expectAt ?? {})) problems.push(differs(at(value, path), expected, captured, path || 'the value'));
  const found = problems.find(Boolean);
  if (found) throw new Error(`${where}: ${found}`);
  for (const [name, path] of Object.entries(step.capture ?? {})) captured.set(name, at(value, path));
}
