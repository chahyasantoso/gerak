import { identity, type Move, type Pose } from "../core/index.ts";
import { checkFinite } from "./check.ts";
import { ease as curves, type Ease } from "./math/ease.ts";
import { mix } from "./math/numbers.ts";

/** One stop in a `keyframes` run: the pose reached at `at`, eased from the previous stop. */
export interface Keyframe {
  /** Time of this stop in the run's units; finite, at least 0, and never below the previous stop. */
  readonly at: number;
  /** Target values reached at `at`; properties left out hold their previous value. */
  readonly to: Pose;
  /** Easing from the previous stop to this one; default `ease.linear`. */
  readonly ease?: Ease;
}

/** Parameters for `keyframes`. */
export interface KeyframesParams {
  /** At least one `{ at, to, ease? }`: the pose `to` reached at `at` (run time units, never below the
   * stop before), eased from the stop before with `ease`, default linear. */
  readonly stops: readonly Keyframe[];
}

/** Validates stops and returns the last stop's time. */
function checkStops(stops: readonly Keyframe[]): number {
  const last = stops[stops.length - 1];
  if (last === undefined) throw new RangeError("keyframes: stops must not be empty.");
  let prevAt = 0;
  for (const stop of stops) {
    if (!Number.isFinite(stop.at) || stop.at < 0)
      throw new RangeError("keyframes: stop.at must be a finite number at least 0.");
    if (stop.at < prevAt)
      throw new RangeError(`keyframes: stop at ${stop.at} comes before ${prevAt}.`);
    checkFinite("keyframes", stop.to);
    prevAt = stop.at;
  }
  return last.at;
}

/** Eases through ordered `stops`, holding omitted properties, until `last.at + 1`, then `null`. */
export const keyframes: Move<KeyframesParams> = (t, start, params) => {
  const { stops } = params;
  const lastAt = checkStops(stops);
  if (t >= lastAt + 1) return null;

  const pose: Pose = {};
  for (const stop of stops)
    for (const name of Object.keys(stop.to))
      if (!(name in pose)) pose[name] = start.pose[name] ?? identity(name);

  let prevAt = 0;
  for (const stop of stops) {
    const u = t >= stop.at ? 1 : t <= prevAt ? 0 : (t - prevAt) / (stop.at - prevAt);
    if (u === 1) {
      for (const [name, target] of Object.entries(stop.to)) pose[name] = target;
    } else if (u > 0) {
      const eased = (stop.ease ?? curves.linear)(u);
      for (const [name, target] of Object.entries(stop.to))
        pose[name] = mix(pose[name] ?? target, target, eased);
    }
    prevAt = stop.at;
  }

  return pose;
};
