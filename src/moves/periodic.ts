import { identity, type Move, type Pose } from "../core/index.ts";
import { checkFinite, checkMs } from "./check.ts";
import { wrap } from "./math/numbers.ts";

export interface OscillateParams {
  /** Peak offset added to each named property's start value. */
  readonly by: Pose;
  /** Period of one full cycle, in the run's time units; above 0. */
  readonly ms: number;
  /** Starting share of the period; default 0. */
  readonly phase?: number;
}

export interface LoopOptions {
  /** Period of one full cycle, in the run's time units; above 0. */
  readonly ms: number;
}

/** Swings each property of `by` around its start value on a sine wave of period `ms`; never ends. */
export const oscillate: Move<OscillateParams> = (t, start, params) => {
  checkMs("oscillate", params.ms);
  const phase = params.phase ?? 0;
  checkFinite("oscillate", { ...params.by, phase });
  const wrapped = wrap(t + phase * params.ms, params.ms);
  const factor = Math.sin((2 * Math.PI * wrapped) / params.ms);
  const pose: Pose = {};
  for (const [name, amplitude] of Object.entries(params.by))
    pose[name] = (start.pose[name] ?? identity(name)) + amplitude * factor;
  return pose;
};

/** Repeats `move` every `options.ms` (`{ ms }`, in the run's time units) from the run's start; never ends,
 * and throws if `move` ends before `ms`. */
export function loop<P>(move: Move<P>, options: LoopOptions): Move<P> {
  checkMs("loop", options.ms);
  return (t, start, params, world) => {
    const pose = move(wrap(t, options.ms), start, params, world);
    if (pose === null) throw new RangeError("loop: move ended before ms.");
    return pose;
  };
}
