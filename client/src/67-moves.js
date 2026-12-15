// 67-moves: the hash, scrolling, transitions and animations. What a dispatch starts there sends its events in later tasks,
// when nothing on the stack shows what caused them (§9.1 "Other late events").

/** What can scroll and has a trigger that hears it: [element, left, top]. A smooth scroll hasn't moved yet when this is read. */
function scrollPlaces() {
  if (!triggerNames.has('scroll') && !triggerNames.has('scrollend')) return [];
  const places = new Set([document]);
  for (const { _htmx } of document.querySelectorAll('[data-htmx-powered]')) {
    for (const spec of _htmx?.triggerSpecs ?? []) {
      if (!/^scroll(end)?$/.test(eventName(spec))) continue;
      for (const { fromElt } of spec.listeners ?? []) if (fromElt instanceof Element) places.add(fromElt);
    }
  }
  return [...places].map(el => {
    const box = el === document ? document.scrollingElement ?? document.documentElement : domOf(el);
    return [el, box.scrollLeft, box.scrollTop];
  });
}

const animations = () => new Set(document.getAnimations?.() ?? []);

const moveState = () => ({ hash: location.hash, scrolled: scrollPlaces(), animated: animations() });

/** Expect the events of what has begun since `before`. A step waits for one only if an element is triggered by it. */
function noteMoves(before, cause) {
  const expect = (el, name, ms = CHANGE_WAIT) => expectEvent(el, name, cause, triggerNames.has(name), ms);
  if (location.hash !== before.hash) {
    expectEvent(window, 'popstate', cause, false); // Chromium has sent it by now
    expect(window, 'hashchange');
  }
  const places = new Map(before.scrolled.map(([el, left, top]) => [el, [left, top]]));
  for (const [el, left, top] of scrollPlaces()) {
    const [x, y] = places.get(el) ?? [left, top];
    if (x !== left || y !== top) for (const name of ['scroll', 'scrollend']) if (`on${name}` in window) expect(el, name);
  }
  for (const animation of animations()) {
    const el = animation.effect?.target;
    if (before.animated.has(animation) || !el) continue;
    const kind = animation instanceof CSSTransition ? 'transition' : animation instanceof CSSAnimation ? 'animation' : null;
    if (!kind) continue;
    const { delay, activeDuration, duration } = animation.effect.getComputedTiming();
    // A scroll-driven one has no duration in time, and a negative delay can put the end before now.
    const lasts = delay + (Number.isFinite(activeDuration) ? activeDuration : Number(duration));
    const ms = (Number.isFinite(lasts) && lasts > 0 ? lasts : 0) + CHANGE_WAIT;
    const names = kind === 'transition' ? ['run', 'start', 'end'] : ['start', 'iteration', 'end'];
    for (const name of names) expectEvent(el, kind + name, cause, name !== 'iteration' && triggerNames.has(kind + name), ms);
    expectEvent(el, `${kind}cancel`, cause, false, ms);
  }
}
