// Running one step of a case (README "Steps"). The page side is harness.js, reached as window.handrailConformance.
import { at, differs } from './match.mjs';
import { SETTLE } from './server.mjs';
import { fillIn } from './text.mjs';

const WITHIN = 20000;

const until = (page, predicate, arg) => page.waitForFunction(predicate, arg, { timeout: 0, polling: 10 });

/** Each kind of step: does it, and gives its value, if it has one. */
const KINDS = {
  call: ({ page, step, given }) => page.evaluate(([member, args, options]) => window.handrailConformance.call(member, args, options),
    [step.call, given(step.args ?? []), { name: step.async ? step.as : null, rejects: step.rejects }]),
  execute: ({ page, step, given }) => page.evaluate(([tool, input, options]) => window.handrailConformance.execute(tool, input, options),
    [step.execute, given(step.input), { name: step.async ? step.as : null, rejects: step.rejects, signal: step.signal }]),
  await: ({ page, step }) => page.evaluate(([name, rejects]) => window.handrailConformance.settle(name, rejects), [step.await, step.rejects]),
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
  async release({ page, server, step, ruleGates }) {
    // The page first, because what the server lets go could replace it. But only for a gate of a rule: a page that waits
    // for the server's answer to a navigation can't be asked anything until that answer goes.
    if (ruleGates.has(step.release)) await page.evaluate(name => window.handrailConformance.release(name), step.release);
    server.release(step.release);
  },
  unpublish: ({ page }) => page.evaluate(() => window.handrailConformance.unpublish()),
  register: ({ page }) => page.evaluate(() => window.handrailConformance.register()),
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
    if (step.look === 'calls') return page.evaluate(() => window.handrailConformance.calls());
    if (step.look === 'tools') return page.evaluate(() => window.handrailConformance.tools());
    throw new Error(`nothing to look at called ${step.look}`);
  },
  configure: ({ page, step }) => page.evaluate(value => window.handrailConformance.configure(value), step.configure),
  actions: ({ page, step, given }) => page.evaluate(([actions, times]) => window.handrailConformance.repeat(actions, times),
    [given(step.actions), step.repeat ?? 1])
};

/** The first difference between a step's value and what the step expects, or null. Captures the refs it names. */
function problemOf({ expect, expectAt = {} }, value, captured) {
  const problems = expect === undefined ? [] : [differs(value, expect, captured, 'the value')];
  for (const [path, expected] of Object.entries(expectAt)) problems.push(differs(at(value, path), expected, captured, path || 'the value'));
  return problems.find(Boolean) ?? null;
}

/** Runs a step and checks what it expects. Throws with a sentence that names the step. */
export async function runStep({ now, step, captured, ...rest }, n) {
  const context = { ...rest, now, step, given: value => fillIn(value, captured, now.templates) };
  const kind = Object.keys(KINDS).find(key => key in step);
  const where = `step ${n} (${kind})`;
  let timer;
  let isLate = false;
  let last = null; // with `until`, why the last look wasn't the end
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => {
      isLate = true;
      reject(new Error(`${where} didn't finish within ${step.within ?? WITHIN} ms${last ? `: ${last}` : ''}`));
    }, step.within ?? WITHIN);
  });
  const doing = (async () => {
    for (;;) {
      const value = await KINDS[kind](context);
      if (!step.until || isLate) return value;
      last = problemOf(step, value, new Map(captured));
      if (!last) return value;
      await new Promise(done => setTimeout(done, 10));
    }
  })();
  doing.catch(() => {}); // if time runs out first, closing the page ends it later
  let value;
  try {
    value = await Promise.race([doing, late]);
  } catch (error) {
    const [said] = error.message.split('\n'); // without the stack that Playwright adds
    throw new Error(said.startsWith(where) ? said : `${where}: ${said}`, { cause: error });
  } finally {
    clearTimeout(timer);
  }
  const problem = problemOf(step, value, captured);
  if (problem) throw new Error(`${where}: ${problem}`);
  for (const [name, path] of Object.entries(step.capture ?? {})) captured.set(name, at(value, path));
}
