// Helpers for the tests of publishing (§13): a stand-in document.modelContext, served as a script of its own.
import { readFileSync } from 'node:fs';
import { open } from './helpers.mjs';

/**
 * The stand-in document.modelContext that the conformance cases use (spec/conformance/scripts/model-context.js), so
 * that there is one. Its comment lists the setup it takes: taken, wait, hold, absent and bare. It is not a browser's.
 */
const STAND_IN = readFileSync(new URL('../../spec/conformance/scripts/model-context.js', import.meta.url), 'utf8');
const attribute = text => text.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;');

const AT = '/model-context.js';

/** Opens a page with the stand-in loaded before htmx and handrail. */
export const openPublishing = (t, body, setup = {}, options = {}) => open(t, body, { ...options,
  head: `<script src="${AT}" data-setup='${attribute(JSON.stringify(setup))}'></script>${options.head ?? ''}`,
  routes: { ...options.routes, [AT]: { type: 'text/javascript', body: STAND_IN } } });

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
