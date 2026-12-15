// Helpers for the tests of publishing (§13): a stand-in document.modelContext, served as a script of its own.
import { open } from './helpers.mjs';

/**
 * The source of a stand-in for the parts of document.modelContext (RESEARCH.md §2.1) that publish uses. It is not a
 * browser's, and nothing it does says what a browser supports. `window.standIn` holds its `tools` by name, a count of
 * `registered` calls, the promises given to `waitForToolsUntil` as `waited`, and `release()`. Setup:
 * - taken: names another script has registered already
 * - wait: to have waitForToolsUntil, which flagged Edge 158 didn't
 * - hold: to keep every registration pending until standIn.release()
 * - absent: to have no document.modelContext; bare: to have one without registerTool
 * executeTool takes a name here, not a Tool, and turns a rejection into a bare OperationError, as the spec says. As in
 * flagged Edge 158 and Chromium 160 on 2026-12-15, a signal aborted before the registration settles rejects it with an
 * AbortError, and aborting unregisters at once, so the same name can be registered again in the same turn.
 */
const standIn = setup => `(() => {
  const setup = ${JSON.stringify(setup)};
  const tools = new Map();
  const log = window.standIn = { tools, registered: 0, waited: [] };
  const held = new Promise(resolve => { log.release = resolve; });
  const context = {
    async registerTool(tool, { signal } = {}) {
      log.registered += 1;
      if (setup.hold) await held;
      if (signal?.aborted) throw new DOMException('signal is aborted without reason', 'AbortError');
      if (!/^[A-Za-z0-9_.-]{1,128}$/.test(tool.name)) throw new TypeError('Not a tool name.');
      if (tools.has(tool.name)) throw new DOMException('That name is taken.', 'InvalidStateError');
      JSON.stringify(tool.inputSchema);
      tools.set(tool.name, tool);
      signal?.addEventListener('abort', () => { if (tools.get(tool.name) === tool) tools.delete(tool.name); }, { once: true });
    },
    async getTools() {
      return [...tools.values()].map(({ name, description, inputSchema, annotations }) =>
        JSON.parse(JSON.stringify({ name, description, inputSchema, annotations })));
    },
    async executeTool(name, input, { signal } = {}) {
      const tool = tools.get(name);
      if (!tool) throw new DOMException('There is no such tool.', 'NotFoundError');
      try {
        return JSON.stringify(await tool.execute(input, { signal: signal ?? new AbortController().signal }));
      } catch {
        throw new DOMException('The tool failed.', 'OperationError');
      }
    }
  };
  if (setup.wait) context.waitForToolsUntil = promise => { log.waited.push(promise); };
  for (const name of setup.taken ?? []) tools.set(name, { name, description: 'Theirs.', execute: async () => 'theirs' });
  const value = setup.absent ? undefined : setup.bare ? {} : context;
  Object.defineProperty(document, 'modelContext', { configurable: true, value });
})();`;

const AT = '/model-context.js';

/** Opens a page with the stand-in loaded before htmx and handrail. */
export const openPublishing = (t, body, setup = {}, options = {}) => open(t, body, { ...options,
  head: `<script src="${AT}"></script>${options.head ?? ''}`,
  routes: { ...options.routes, [AT]: { type: 'text/javascript', body: standIn(setup) } } });

/**
 * Publishes with a rule whose body is `rule`. It records what it is given in `window.seen`. Gives what publish gave, or
 * the error's name and message. `window.published` keeps the result.
 */
export const publish = (page, rule = 'return true;', more = '') => page.evaluate(`(async () => {
  window.seen ??= [];
  try {
    window.published = await htmx.handrail.publish({ allow: (about, { signal }) => { seen.push(about); ${rule} }, ${more} });
    return 'unpublish' in published ? { ...published, unpublish: typeof published.unpublish } : published;
  } catch (error) {
    return error.name + ': ' + error.message;
  }
})()`);

/** Calls a published tool as a browser's agent would, and gives its result. */
export const run = (page, name, input) => page.evaluate(async ([tool, given]) =>
  JSON.parse(await document.modelContext.executeTool(tool, given)), [name, input]);

/** Runs handrail_act through WebMCP with these steps. */
export const actHere = (page, ...steps) => run(page, 'handrail_act', { steps });

export const listed = page => page.evaluate(() => document.modelContext.getTools());
export const seen = page => page.evaluate(() => window.seen);
