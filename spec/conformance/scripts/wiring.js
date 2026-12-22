// Page wiring for a conformance case (format handrail-conformance/1): listeners that a page script of the case's
// kind would add. Its data-setup is a list of { "at": selector, "on": event type, "do": [actions] }. Each listener is
// added to the element found once the body is there, so it still hears that element after it is removed. `at` can also
// be "document" or "window". The actions are actions.js's, which must be loaded first, and get the listener's event.
(() => {
  'use strict';
  const wiring = JSON.parse(document.currentScript?.dataset.setup || '[]');
  const places = { document, window };
  addEventListener('DOMContentLoaded', () => {
    for (const { at, on, do: actions } of wiring) {
      const place = Object.hasOwn(places, at) ? places[at] : document.querySelector(at);
      if (!place) throw new Error(`conformance: nothing on the page matches ${at}`);
      place.addEventListener(on, event => window.handrailConformance.run(actions, 0, event));
    }
  });
})();
