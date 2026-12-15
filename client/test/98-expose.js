// Joined into the client for tests only (see helpers.mjs). It reaches what the released file keeps to itself.
members.internals = {
  /** resolveStep, with the controls turned into something that can leave the page. */
  resolve(step) {
    const plain = control => control && { id: control.el.id, ...describeShort(control) };
    const found = resolveStep(step);
    if (found.error) return found;
    return 'submitter' in found
      ? { control: plain(found.control), submitter: plain(found.submitter) }
      : { control: plain(found.control) };
  },
  whyUnusable: step => whyUnusable(resolveStep(step).control),
  /** act as a browser's agent calls it, but with only the page's rule: publish always adds one of its own. */
  actAs: (via, input, options) => startCall(input, options, via),
  countRefs: () => entries.size,
  countSteps: () => recentSteps.size,
  settings
};
