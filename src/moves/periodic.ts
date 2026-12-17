import { identity, type Move, type Pose, type Start, type World } from "../core/index.ts";
import { checkFinite, checkMs } from "./check.ts";
import { clamp, smoothstep, wrap } from "./math/numbers.ts";
import { memo } from "./memo.ts";

export interface OscillateParams {
  /** Peak offset added to each named property's start value. */
  readonly by: Pose;
  /** Period of one full cycle, in the run's time units; above 0. */
  readonly ms: number;
  /** Starting share of the period; default 0. */
  readonly phase?: number;
  /** Blend `phase` in over the first quarter period, so the swing starts at the start pose; default true.
   * false starts at `phase`'s share at once, a jump from the start pose. */
  readonly fromRest?: boolean;
}

export interface LoopOptions {
  /** Period of one full cycle, in the run's time units; above 0. */
  readonly ms: number;
}

/** The share of `phase` that has blended in by `t`: 0 at 0, 1 from `ms / 4`, flat at both ends. */
function phaseShare(t: number, ms: number): number {
  const u = clamp(t / (ms / 4), 0, 1);
  return smoothstep(u);
}

const phaseOf = memo((params: OscillateParams) => {
  checkMs("oscillate", params.ms);
  const phase = params.phase ?? 0;
  checkFinite("oscillate", { ...params.by, phase });
  return phase;
});

/** Swings each property of `by` around its start value on a sine wave of period `ms`; never ends.
 * With a `phase`, it starts at the start pose and reaches the phase's place within a quarter period. */
export const oscillate: Move<OscillateParams> = (t, start, params) => {
  const phase = phaseOf(params);
  const share = params.fromRest === false || phase === 0 ? 1 : phaseShare(t, params.ms);
  const wrapped = wrap(t + phase * share * params.ms, params.ms);
  const factor = Math.sin((2 * Math.PI * wrapped) / params.ms);
  const pose: Pose = {};
  for (const [name, amplitude] of Object.entries(params.by))
    pose[name] = (start.pose[name] ?? identity(name)) + amplitude * factor;
  return pose;
};

const BISECTIONS = 52;

/** Repeats `move` every `options.ms` (`{ ms }`, in the run's time units) from the run's start; never ends.
 * Where `move` has ended before `ms`, it holds `move`'s last pose until the next round. */
export function loop<P>(move: Move<P>, options: LoopOptions): Move<P> {
  checkMs("loop", options.ms);
  const ends = new WeakMap<Start, { readonly params: P; readonly given: number }>();
  /** The latest round time at which `move` still gives a pose, found once per start and params. */
  const lastGiven = (start: Start, params: P, world: World): number => {
    const known = ends.get(start);
    if (known !== undefined && known.params === params) return known.given;
    let given = 0;
    let ended = options.ms;
    if (move(given, start, params, world) === null)
      throw new RangeError("loop: move gives no pose at its start.");
    for (let i = 0; i < BISECTIONS; i += 1) {
      const middle = (given + ended) / 2;
      if (move(middle, start, params, world) === null) ended = middle;
      else given = middle;
    }
    ends.set(start, { params, given });
    return given;
  };
  return (t, start, params, world) => {
    const pose = move(wrap(t, options.ms), start, params, world);
    if (pose !== null) return pose;
    const last = move(lastGiven(start, params, world), start, params, world);
    if (last === null) throw new RangeError("loop: move gives no pose at its start.");
    return last;
  };
}
