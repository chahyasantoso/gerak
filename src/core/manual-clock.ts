import type { Clock } from "./types.ts";

export interface ManualClock extends Clock {
  /** Sets now to `time` and runs, once each, the ticks scheduled before the move. */
  to(time: number): void;
  /** Moves now on by `ms`, as `to(now() + ms)`. */
  step(ms: number): void;
  /** Sets now to `time` without running a tick, as when a call lands between two frames. */
  set(time: number): void;
  /** Whether a tick is waiting for the next move of the clock. */
  pending(): boolean;
}

export function createManualClock(start = 0): ManualClock {
  let now = start;
  let waiting = new Set<() => void>();
  const set = (time: number): void => {
    if (!(time >= now)) throw new RangeError(`gerak: the clock cannot move from ${now} to ${time}`);
    now = time;
  };
  const to = (time: number): void => {
    set(time);
    const ticks = waiting;
    waiting = new Set();
    for (const tick of ticks) tick();
  };
  return {
    now: () => now,
    schedule: (tick) => {
      waiting.add(tick);
    },
    to,
    set,
    step: (ms) => to(now + ms),
    pending: () => waiting.size > 0,
  };
}
