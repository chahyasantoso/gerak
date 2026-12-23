import type { Clock } from "../core/index.ts";
import { VIRTUAL_TIME_FLAG } from "../core/reader.ts";

/** How long after a frame the next one, already asked for, is still taken to follow it, in ms. */
const FOLLOWS_WITHIN = 100;

/** The browser clock, in `performance.now()` ms. A tick runs at the next animation frame, at that frame's own
 * time, and `now` holds there until the next one: it runs on by itself with no frame asked for, or after 100 ms. */
export function createFrameClock(): Clock {
  let last = -Infinity;
  /** When the last frame's tick began, on `performance.now()`. */
  let drawnAt = -Infinity;
  let waiting = 0;
  let ticking = false;

  return {
    now: () => {
      const real = performance.now();
      // A tool that sets the time plays each step at its own time, so it is read as it is.
      if (Reflect.get(globalThis, VIRTUAL_TIME_FLAG) === true) return real;
      if (ticking || (waiting > 0 && real - drawnAt < FOLLOWS_WITHIN)) return last;
      last = Math.max(last, real);
      return last;
    },
    schedule: (tick) => {
      waiting += 1;
      requestAnimationFrame((time) => {
        waiting -= 1;
        last = Math.max(last, time);
        drawnAt = performance.now();
        ticking = true;
        try {
          tick();
        } finally {
          ticking = false;
        }
      });
    },
  };
}
