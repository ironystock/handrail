// The demo page's agent: a fixed script, not a model. It runs the task below in order, decides nothing, and starts only
// when a person presses Run. It calls only the tools that document.modelContext lists, which are those that handrail
// registered from this page (app.js publishes them), and shows every call and its result.
(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const context = document.modelContext;
  // The path the server puts every route under (-base), or ''.
  const base = document.documentElement.dataset.base ?? '';

  // The polyfill installs document.modelContext only where the browser has none, so a getter that is the browser's own
  // code means the browser's WebMCP.
  const getter = Object.getOwnPropertyDescriptor(Document.prototype, 'modelContext')?.get;
  const isNative = typeof getter === 'function' && /\{\s*\[native code\]\s*\}$/.test(Function.prototype.toString.call(getter));
  const api = !context ? 'none' : isNative ? 'browser' : 'polyfill';
  const API_TEXT = {
    browser: 'this browser\'s own WebMCP',
    polyfill: 'the W3C WebMCP polyfill 0.2.2, which this page loads',
    none: 'nowhere: this page has no document.modelContext (WebMCP needs a secure context), so the script can\'t run',
  };

  const NEW = 'Example: filed by the scripted agent';
  // [what the step is for, tool, input]. A step that fails stops the script, unless a person declined or a rule refused.
  const TASK = [
    ['Read the page', 'handrail_snapshot', {}],
    ['Open the New issue dialog, which shows the create_issue tool', 'handrail_act', { steps: [{ do: 'press', label: 'New issue' }] }],
    ['File an issue with the named tool', 'create_issue', { title: NEW, body: 'Filed by the demo script.', label: 'docs' }],
    ['Close another issue with the named row tool', 'close_issue', { row: 'Example: keyboard shortcut for search' }],
    ['Delete the new issue. The page asks you first', 'handrail_act', { steps: [{ do: 'press', label: 'Delete', row: NEW }] }],
    ['Transfer ownership, which the page\'s rule for WebMCP refuses', 'handrail_act',
      { steps: [{ do: 'set', label: 'New owner', value: 'Sam Example' }, { do: 'press', label: 'Transfer ownership' }] }],
  ];

  // Everything reaches the page as text, never as HTML.
  const element = (name, text, className) => {
    const e = document.createElement(name);
    if (text !== undefined) e.textContent = text;
    if (className) e.className = className;
    return e;
  };

  /** One line of the transcript, with the call and, once it is there, the result in full. */
  const entry = (heading, call) => {
    const li = element('li');
    const said = element('p', 'Running…');
    li.append(element('strong', heading), element('code', call, 'call'), said);
    byId('demo-transcript').append(li);
    return (text, result) => {
      said.textContent = text;
      if (result === undefined) return;
      const details = element('details');
      details.append(element('summary', 'Result'), element('pre', JSON.stringify(result, null, 2)));
      li.append(details);
    };
  };

  const summary = (name, result) => {
    if (name === 'handrail_snapshot') return `Sees ${result.controls.length} controls on “${result.title}”.`;
    if (!result.ok) return `Not done (${result.error.code}): ${result.error.message}`;
    const sent = result.steps.flatMap((step) => step.requests).filter((one) => !one.followUp)
      .map((one) => `${one.method} ${one.path} ${one.status}${one.approvedBy ? `, approved by the ${one.approvedBy}` : ''}`);
    return `Done. ${sent.length ? `Sent ${sent.join('; ')}.` : 'Sent nothing.'}`;
  };

  /** A tool as listed now. A tool that is registered again is a new Tool, so it is looked up before each call. */
  const find = async (name) => {
    for (let tries = 0; tries < 20; tries += 1) {
      const tool = (await context.getTools()).find((one) => one.name === name);
      if (tool) return tool;
      await new Promise((done) => setTimeout(done, 100));
    }
    return null;
  };

  const run = async () => {
    const names = (await context.getTools()).map((tool) => tool.name);
    entry('List the tools', 'getTools()')(`${names.length} tools: ${names.join(', ')}.`);
    for (const [heading, name, input] of TASK) {
      const say = entry(heading, `executeTool(${name}, ${JSON.stringify(input)})`);
      const tool = await find(name);
      if (!tool) return say(`There is no tool ${name}. The script stops.`);
      if (name === 'handrail_act' && input.steps[0].label === 'Delete') say('Waiting for you to approve or decline in the dialog…');
      let result;
      try {
        result = JSON.parse(await context.executeTool(tool, input));
      } catch (error) {
        return say(`The call failed (${error.name}). The script stops.`);
      }
      say(summary(name, result), result);
      if (result.ok === false && !['declined', 'refused'].includes(result.error.code)) return say(`${summary(name, result)} The script stops.`);
    }
    // The server's own log: each line says whether the request claimed to come from an agent.
    const page = new DOMParser().parseFromString(await (await fetch(`${base}/activity`)).text(), 'text/html');
    const lines = [...page.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim());
    entry('What the server logged, newest first', `GET ${base}/activity`)(lines.join(' | '));
  };

  document.addEventListener('DOMContentLoaded', async () => {
    const button = byId('demo-run');
    byId('demo').dataset.api = api;
    byId('demo-api').textContent = API_TEXT[api];
    if (api === 'none') return;
    if (!(await window.issuesPublished)?.supported) {
      byId('demo-api').textContent += '. handrail published nothing, so the script can\'t run';
      return;
    }
    button.disabled = false;
    button.addEventListener('click', async () => {
      button.disabled = true;
      await run().catch((error) => entry('The script failed', String(error))(''));
      button.textContent = 'Done. Reset the example to run it again';
    }, { once: true });
  });
})();
