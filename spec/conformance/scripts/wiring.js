// Page wiring for a conformance case (format handrail-conformance/1): listeners that a page script of the case's
// kind would add. Its data-setup is a list of { "at": selector, "on": event type, "do": [actions] }. Each listener is
// added to the element found once the body is there, so it still hears that element after it is removed. The actions
// are harness.js's, which must be loaded first.
(() => {
  'use strict';
  const wiring = JSON.parse(document.currentScript?.dataset.setup || '[]');
  addEventListener('DOMContentLoaded', () => {
    for (const { at, on, do: actions } of wiring) {
      const el = document.querySelector(at);
      if (!el) throw new Error(`conformance: nothing on the page matches ${at}`);
      el.addEventListener(on, () => window.handrailConformance.run(actions));
    }
  });
})();
