// 98-renew: publishing the named tools, and keeping them in step with the page (§14.4). Each change of a registration
// fires its own toolchange event, so only the tools whose definitions changed are withdrawn or registered again.

/** name -> { print, controller }: registered, or being registered, by the publication in `renewal`. */
const namedRegistered = new Map();
/** { context, signal, allow } while named tools are published. */
let renewal = null;
let isRenewDue = false;

/** Start publishing named tools. Gives the promise of the first registrations, which never rejects. */
function publishNamed(context, signal, allow) {
  renewal = { context, signal, allow };
  signal.addEventListener('abort', () => {
    if (renewal?.signal !== signal) return;
    renewal = null; // which stops the recomputing; the abort itself withdraws every tool
    namedRegistered.clear();
  }, { once: true });
  return renewNamed();
}

/** Register what is new or changed, and withdraw what has gone or changed. Gives a promise that never rejects. */
function renewNamed() {
  if (!renewal) return Promise.resolve();
  const { context, signal, allow } = renewal;
  const tools = namedTools();
  const prints = new Map([...tools].map(([name, { title, description, inputSchema, annotations }]) =>
    [name, JSON.stringify([title, description, inputSchema, annotations])]));
  for (const [name, entry] of namedRegistered) {
    if (prints.get(name) === entry.print) continue;
    entry.controller.abort();
    namedRegistered.delete(name);
  }
  const pending = [];
  for (const [name, print] of prints) {
    if (namedRegistered.has(name)) continue;
    const { title, description, inputSchema, annotations } = tools.get(name);
    const controller = new AbortController();
    const entry = { print, controller };
    namedRegistered.set(name, entry); // before the await, so the next look compares with what is meant
    const both = AbortSignal.any([signal, controller.signal]);
    const tool = { name, description, inputSchema: structuredClone(inputSchema), annotations: { ...annotations },
      execute: executeFor(name, allow, both) };
    if (title !== undefined) tool.title = title;
    pending.push(registration(context, tool, both).catch(error => {
      if (both.aborted) return; // withdrawn by the client itself
      if (namedRegistered.get(name) === entry) namedRegistered.delete(name); // so a later look tries again
      const taken = error?.name === 'InvalidStateError' ? ': another script has taken the name' : '';
      warnOnce(null, `the tool ${quote(name)} isn't published${taken || `: WebMCP refused it (${error?.name})`}.`);
    }));
  }
  return Promise.all(pending);
}

/** After a response, once, in a task of its own, because htmx awaits between the swaps of one response (§14.4). */
function renewSoon() {
  if (!renewal || isRenewDue) return;
  isRenewDue = true;
  const { port1, port2 } = new MessageChannel(); // not a timer, which a hidden tab slows down
  port1.onmessage = () => {
    port1.close();
    isRenewDue = false;
    try {
      if (renewal) waitUntil(renewal.context, renewNamed());
    } catch (error) {
      report(error);
    }
  };
  port2.postMessage(null);
}

onHook('htmx_after_process', renewSoon);
onHook('htmx_finally_swap', renewSoon); // a delete swap processes nothing
