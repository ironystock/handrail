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
  describe: (selector, options) => {
    const page = readPage();
    return describe(page.controlOf(document.querySelector(selector)), options);
  },
  confirm: (selector, verb) => confirmOf(readPage().controlOf(document.querySelector(selector)), verb),
  /** act as it will be called for a browser's agent. Level 2 isn't built, so nothing else can do this. */
  actAs: (via, input, options) => startCall(input, options?.signal, via),
  normalize,
  countRefs: () => entries.size,
  settings,
  later
};
