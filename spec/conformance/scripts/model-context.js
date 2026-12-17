// A stand-in for the parts of WebMCP's document.modelContext that publishing uses (spec §13), for conformance cases
// and the client's own tests. It is not a browser's, and nothing it does says what a browser supports. Load it before
// htmx and the client. Its data-setup is JSON:
// - taken: names another script has registered already
// - wait: to have waitForToolsUntil, which flagged Edge 158 didn't
// - hold: to keep every registration pending until standIn.release()
// - absent: to have no document.modelContext; bare: to have one without registerTool
// `window.standIn` holds its `tools` by name, a count of `registered` calls, the promises given to waitForToolsUntil as
// `waited`, and `release()`. executeTool takes a name here, not a Tool, and turns a rejection into a bare
// OperationError, as the WebMCP draft says. As in flagged Edge 158 and Chromium 160 on 2026-12-15, a signal aborted
// before the registration settles rejects it with an AbortError, and aborting unregisters at once, so the same name can
// be registered again in the same turn.
(() => {
  'use strict';
  const setup = JSON.parse(document.currentScript?.dataset.setup || '{}');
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
})();
