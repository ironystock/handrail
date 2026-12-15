// 97-publish: publishing the page tools to WebMCP (§13). Nothing is registered until publish() is called, and all of it
// goes through document.modelContext here, because the draft may move registration elsewhere (§13.2).

/** The hints of §13.3. They are hints: nothing relies on an agent honouring them. */
const HINTS = {
  handrail_snapshot: { readOnlyHint: true, untrustedContentHint: true, consequentialHint: false },
  handrail_query: { readOnlyHint: true, untrustedContentHint: true, consequentialHint: false },
  handrail_act: { readOnlyHint: false, untrustedContentHint: true, consequentialHint: true }
};

/** The AbortController of what is published, from the moment publish() is called. Only its own unpublish clears it. */
let publishing = null;

/**
 * The page's rule and the published one as the single rule of a call from WebMCP (§10.4), so that every check that asks
 * whether there is a rule sees one. The page's is asked first, and the published one only if it permits. Each gets its
 * own copy of the subject; a pair that answers at once answers at once; askRule gives them one timeout and one signal.
 */
function bothRules(pageRule, published) {
  if (!pageRule || !published) return pageRule ?? published ?? null;
  return (subject, options) => {
    const theirs = structuredClone(subject); // before the page's rule can change its copy
    const next = answer => (answer === true || answer === 'approve') && !options.signal.aborted
      ? published(theirs, options) : false;
    const first = pageRule(subject, options);
    return isPromise(first) ? Promise.resolve(first).then(next) : next(first);
  };
}

/** An act, or a named tool, may have sent something before it failed. A read hasn't. */
const brokenResult = name => ({ ok: false,
  ...fail('refused', 'handrail failed. Tell the person.', name.startsWith('handrail_') && name !== 'handrail_act' ? {} : { outcome: 'unknown' }) });

/**
 * The `execute` of one tool, a page tool or a named one (§14). It resolves, never rejects: a rejection reaches the agent
 * without our message (§13.3). A named tool that has left the page since it was registered is `gone`.
 */
function executeFor(name, allow, withdrawn) {
  return async (input, options) => {
    try {
      if (withdrawn.aborted) return { ok: false, ...fail('refused', 'This tool has been withdrawn by the page.') };
      if (name === 'handrail_snapshot') return snapshot();
      if (name === 'handrail_query') return query(input);
      if (name === 'handrail_act') return await startCall(input, { signal: options?.signal }, 'webmcp', allow);
      const gone = { ok: false, ...fail('gone', `The tool ${quote(name)} is no longer on the page. Look again.`) };
      return await callTool(name, input, { signal: options?.signal }, 'webmcp', allow, gone);
    } catch (error) {
      report(error);
      return brokenResult(name);
    }
  };
}

/** Tell the browser that tools are being registered, where it can be told, so an agent doesn't read half of them. */
function waitUntil(context, promise) {
  if (typeof context.waitForToolsUntil !== 'function') return;
  try {
    context.waitForToolsUntil(promise);
  } catch (error) {
    report(error);
  }
}

/** A registration as a promise, also when registerTool throws or returns something else. */
const registration = (context, tool, signal) => new Promise(resolve => resolve(context.registerTool(tool, { signal })));

/** §13.1. Resolves { supported: false } without document.modelContext, else { supported, tools, unpublish }. */
async function publish(options) {
  const { allow, page = true, named = true, ...unknown } = options ?? {};
  if (typeof allow !== 'function') throw new TypeError('publish(): allow must be a function, even if it is () => true');
  if (Object.keys(unknown).length) throw new TypeError(`publish() doesn't know ${Object.keys(unknown).join(', ')}`);
  for (const [key, value] of Object.entries({ page, named })) {
    if (typeof value !== 'boolean') throw new TypeError(`publish(): ${key} must be true or false`);
  }
  const context = document.modelContext; // never navigator.modelContext, which Chrome removed (§13.2)
  if (typeof context?.registerTool !== 'function') return { supported: false };
  if (publishing) throw new DOMException('publish(): already published. Call unpublish() first.', 'InvalidStateError');
  const controller = new AbortController();
  publishing = controller;
  const withdraw = () => {
    controller.abort();
    if (publishing === controller) publishing = null;
  };
  const tools = (page ? TOOLS : []).map(({ name, description, inputSchema }) => ({ name, description,
    inputSchema: structuredClone(inputSchema), annotations: { ...HINTS[name] }, execute: executeFor(name, allow, controller.signal) }));
  const all = Promise.allSettled(tools.map(tool => registration(context, tool, controller.signal)));
  // Named tools stand on their own: one that is refused is skipped, with a warning (§14.4). `tools` lists only page tools.
  waitUntil(context, Promise.all([all, named && publishNamed(context, controller.signal, allow)]).then(([settled]) => settled));
  const results = await all;
  const at = results.findIndex(({ status }) => status === 'rejected');
  if (at !== -1) {
    withdraw(); // which unregisters the others (§13.2)
    const { reason } = results[at];
    throw new Error(`publish(): WebMCP refused ${tools[at].name}: ${reason?.message || reason}`, { cause: reason });
  }
  return { supported: true, tools: tools.map(({ name }) => name), unpublish: withdraw };
}

Object.assign(members, { publish });
