import { identity, type Move, type Pose, type Start } from "../core/index.ts";
import { checkFinite } from "./check.ts";
import { ease as curves, type Ease } from "./math/ease.ts";
import { mix } from "./math/numbers.ts";
import { memo } from "./memo.ts";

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
  /** Monotone cubic through each key's stops; `true` ends at rest, `{ end: "moving" }` keeps the last
   * span's slope. Cannot be combined with `stop.ease`. */
  readonly smooth?: true | { readonly end: "rest" | "moving" };
}

interface Knot {
  readonly at: number;
  readonly value: number;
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

/** One key's knots and the monotone cubic's slope at each. */
interface Spline {
  readonly knots: readonly Knot[];
  readonly slopes: readonly number[];
}

/** The slope at each knot: 0 where the key turns, and the last one 0 or the last span's slope. */
function slopesOf(knots: readonly Knot[], end: "rest" | "moving"): number[] {
  const n = knots.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    if (a === undefined || b === undefined) continue;
    d.push((b.value - a.value) / (b.at - a.at));
  }

  let endSlope: number;
  switch (end) {
    case "rest":
      endSlope = 0;
      break;
    case "moving":
      endSlope = d[n - 2] ?? 0;
      break;
  }

  const m: number[] = [0];
  for (let i = 1; i < n - 1; i++) {
    const d0 = d[i - 1];
    const d1 = d[i];
    const prev = knots[i - 1];
    const cur = knots[i];
    const next = knots[i + 1];
    if (
      d0 === undefined ||
      d1 === undefined ||
      prev === undefined ||
      cur === undefined ||
      next === undefined ||
      d0 * d1 <= 0
    ) {
      m.push(0);
    } else {
      const h0 = cur.at - prev.at;
      const h1 = next.at - cur.at;
      const w1 = 2 * h1 + h0;
      const w2 = h1 + 2 * h0;
      m.push((w1 + w2) / (w1 / d0 + w2 / d1));
    }
  }
  m.push(endSlope);
  return m;
}

/** Evaluates a monotone cubic Hermite spline at `t`. */
function sampleSmooth({ knots, slopes: m }: Spline, t: number): number {
  const n = knots.length;
  const first = knots[0];
  const last = knots[n - 1];
  if (first === undefined || last === undefined) return 0;
  if (n === 1 || t <= first.at) return first.value;
  if (t >= last.at) return last.value;

  let i = 0;
  while (i < n - 2) {
    const next = knots[i + 1];
    if (next === undefined || t <= next.at) break;
    i++;
  }
  const a = knots[i];
  const b = knots[i + 1];
  const m0 = m[i];
  const m1 = m[i + 1];
  if (a === undefined || b === undefined || m0 === undefined || m1 === undefined) return last.value;
  const h = b.at - a.at;
  const u = (t - a.at) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * a.value +
    (u3 - 2 * u2 + u) * h * m0 +
    (-2 * u3 + 3 * u2) * b.value +
    (u3 - u2) * h * m1
  );
}

/** Builds per-key knot lists for `smooth` and validates smooth-specific rules. */
function smoothKnots(stops: readonly Keyframe[], startPose: Pose): Map<string, Knot[]> {
  const byKey = new Map<string, Knot[]>();
  const atZero = new Set<string>();
  for (const stop of stops) {
    if (stop.ease !== undefined)
      throw new RangeError("keyframes: smooth cannot be combined with stop.ease.");
    for (const [name, target] of Object.entries(stop.to)) {
      let knots = byKey.get(name);
      if (knots === undefined) {
        knots = [{ at: 0, value: startPose[name] ?? identity(name) }];
        byKey.set(name, knots);
      }
      if (stop.at === 0) {
        if (atZero.has(name))
          throw new RangeError(`keyframes: duplicate stop at 0 for "${name}" with smooth.`);
        atZero.add(name);
        knots[0] = { at: 0, value: target };
      } else {
        const prev = knots[knots.length - 1];
        if (prev !== undefined && prev.at === stop.at)
          throw new RangeError(
            `keyframes: duplicate stop at ${stop.at} for "${name}" with smooth.`,
          );
        knots.push({ at: stop.at, value: target });
      }
    }
  }
  return byKey;
}

/** Per params: the last stop's time and, for `smooth`, each key's spline per start. */
const prepared = memo((params: KeyframesParams) => {
  const { stops, smooth } = params;
  const lastAt = checkStops(stops);
  if (smooth === undefined) return { lastAt, splines: undefined };
  const end = smooth === true ? "rest" : smooth.end;
  const splines = memo((start: Start) => {
    const byKey = new Map<string, Spline>();
    for (const [name, knots] of smoothKnots(stops, start.pose))
      byKey.set(name, { knots, slopes: slopesOf(knots, end) });
    return byKey;
  });
  return { lastAt, splines };
});

/** Eases through ordered `stops`, holding omitted properties, until `last.at + 1`, then `null`. */
export const keyframes: Move<KeyframesParams> = (t, start, params) => {
  const { stops } = params;
  const { lastAt, splines } = prepared(params);
  if (splines !== undefined) {
    const byKey = splines(start);
    if (t >= lastAt + 1) return null;
    const pose: Pose = {};
    for (const [name, spline] of byKey) pose[name] = sampleSmooth(spline, t);
    return pose;
  }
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
