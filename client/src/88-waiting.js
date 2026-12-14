// 88-waiting: how long a step waits, and for what (§9.2, §9.3, §9.5).

/** A step's time. It stands still while a rule or a person is being asked. */
function makeClock(ms) {
  let left = ms;
  let since = performance.now();
  let pauses = 0;
  let timer = null;
  const start = () => {
    since = performance.now();
    timer = setTimeout(() => {
      clock.isUp = true;
      changed();
    }, timerMs(left));
  };
  const clock = {
    isUp: false,
    pause() {
      if (pauses++ > 0) return;
      clearTimeout(timer);
      left -= performance.now() - since;
    },
    resume() {
      if (--pauses === 0 && !clock.isUp) start();
    },
    stop() {
      clearTimeout(timer);
      pauses = Infinity;
    }
  };
  start();
  return clock;
}

/** Wait until test() holds. Gives 'done', 'timeout' when the step's clock runs out, or 'stopped' when the call ends. */
function until(step, test) {
  return new Promise((resolve, reject) => {
    const look = () => {
      try {
        const result = step.call.stop ? 'stopped' : test() ? 'done' : step.clock.isUp ? 'timeout' : null;
        if (!result) return;
        watchers.delete(look);
        resolve(result);
      } catch (error) {
        watchers.delete(look);
        reject(error);
      }
    };
    watchers.add(look);
    look();
  });
}

/** The longest that a likely owner may take to make its request, because of `delay` or `throttle`. */
function longestDelay(owners) {
  const waits = owners.flatMap(({ specs }) => specs.map(({ delay, throttle }) =>
    window.htmx.parseInterval(delay ?? throttle) ?? 0));
  return Math.max(0, ...waits);
}

/**
 * After a dispatch, give those owners their time. `quiet` holds while a delayed request may still come: no request
 * of a delayed owner has been seen, and its delay isn't over.
 */
function expectDelayed(step, owners) {
  const slow = owners.filter(one => longestDelay([one]) > 0);
  if (slow.length === 0) return;
  step.delayed = new Set(slow.map(({ owner }) => owner));
  setTimeout(() => {
    step.delayed = null;
    changed();
  }, timerMs(longestDelay(slow) + 1));
}

const isWaitingForDelayed = ({ delayed, links: made }) => delayed !== null
  && [...delayed].some(owner => !made.some(link => link.owner === owner));

/** Every request the step caused has ended, and so has every state change (§9.3). */
const isSettled = step => step.links.every(({ ended }) => ended) && step.coming.size === 0 && !isWaitingForDelayed(step);
