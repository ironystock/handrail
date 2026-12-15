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

/** Every request the step caused has ended, and so has every state change (§9.3). */
const isSettled = step => step.links.every(({ ended }) => ended) && step.coming.size === 0 && !isWaitingForDelayed(step);
