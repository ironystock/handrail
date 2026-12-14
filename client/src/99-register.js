// 99-register: the last fragment. Until here nothing has touched the page, and if htmx refuses, nothing ever does.

/** Run every handler for one hook. One that throws is reported and doesn't stop the others, or htmx (§4.2). */
function runHook(handlers, args) {
  let result;
  for (const handler of handlers) {
    try {
      if (handler(...args) === false) result = false;
    } catch (error) {
      console.error('handrail:', error);
    }
  }
  return result;
}

function register() {
  const htmx = window.htmx;
  if (typeof htmx?.registerExtension !== 'function') {
    console.warn('handrail: htmx 4 was not found. Load it before hx-handrail.js.');
    return;
  }
  const extension = { init: internals => { api = internals; } };
  for (const [name, handlers] of hookLists) extension[name] = (...args) => runHook(handlers, args);
  // false means that the page's `extensions` list leaves handrail out, or that it is already loaded.
  if (htmx.registerExtension('handrail', extension) === false) return;
  for (const start of startups) start();
  htmx.handrail = Object.freeze(members);
}

register();
