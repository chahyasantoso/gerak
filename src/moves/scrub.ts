import type { Move } from "../core/index.ts";
import { checkMs } from "./check.ts";
import { clamp } from "./math/numbers.ts";

export interface ScrubOptions {
  /** End of the scrubbed range, in the run's time units; above 0. */
  readonly ms: number;
}

/** Clamps `t` to `[0, options.ms]` (`{ ms }`) so a value-driven run never ends and plays backwards when
 * the value falls; throws if `move` returns null inside `[0, ms]`. */
export function scrub<P>(move: Move<P>, options: ScrubOptions): Move<P> {
  checkMs("scrub", options.ms);
  return (t, start, params, world) => {
    const pose = move(clamp(t, 0, options.ms), start, params, world);
    if (pose === null) throw new RangeError("scrub: move ended inside [0, ms].");
    return pose;
  };
}
