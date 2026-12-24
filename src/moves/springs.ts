import { identity, type LaneMode, type Move, type Pose, type Start } from "../core/index.ts";
import { checkFinite } from "./check.ts";
import {
  SPRING_DAMPING,
  SPRING_STIFFNESS,
  spring as springAt,
  springLanding,
  type SpringOptions,
} from "./math/spring.ts";
import { memo } from "./memo.ts";
import { shortWay } from "./turns.ts";

/** A unit-mass spring. It rings when damping is below `2 * sqrt(stiffness)`; the defaults, 170 and
 * 26, sit just under that: no visible ring, settled to the eye in about half a second. */
export interface SpringParams {
  /** Pull towards the target per second squared, per unit away; above 0. Default 170. */
  readonly stiffness?: number;
  /** Drag on the speed per second; above 0. Default 26. */
  readonly damping?: number;
}

export interface SpringToParams extends SpringParams {
  /** Where each named property goes. */
  readonly to: Pose;
  /** Keys that come round, each with its full turn (`{ rotate: 360 }`): they go to `to` the short way. */
  readonly wrap?: Pose;
}

export interface KickParams extends SpringParams {
  /** Units per second added to each property's speed; the spring brings it back to its rest. */
  readonly speed: Pose;
  /** Where a kicked property settles. Default: its identity in an `add` lane, where it began in a
   * `replace` lane. Keys not in `speed` are ignored. */
  readonly rest?: Pose;
}

export interface ShiftParams extends SpringParams {
  /** Offset in px added to `x` and/or `y` at the start, then sprung back to 0. */
  readonly by: { readonly x?: number; readonly y?: number };
}

const SHIFTED = ["x", "y"] as const;

/** A spring's options, checked, and when a property that moves lands: the same time for every one. */
export interface Prepared {
  readonly options: SpringOptions;
  readonly landing: number;
}

export function prepared(name: string, params: SpringParams, targets: Pose): Prepared {
  const options = {
    stiffness: params.stiffness ?? SPRING_STIFFNESS,
    damping: params.damping ?? SPRING_DAMPING,
  };
  checkFinite(name, { ...targets, ...options });
  if (!(options.stiffness > 0) || !(options.damping > 0))
    throw new RangeError(`${name}: stiffness and damping must be above 0.`);
  return { options, landing: springLanding(1, 0, options) };
}

/** Each property springs from `from` at `speed` to `to`; it lands on `to` exactly once its motion
 * is below a ten-thousandth of its size, holds there 1 ms, and then returns null. */
export function settle(
  t: number,
  from: Pose,
  speed: Pose,
  to: Pose,
  spring: Prepared,
): Pose | null {
  let end = 0;
  for (const [name, target] of Object.entries(to))
    if ((from[name] ?? identity(name)) !== target || (speed[name] ?? 0) !== 0) end = spring.landing;
  if (t >= end + 1) return null;
  if (t >= end) return { ...to };
  const pose: Pose = {};
  for (const [name, target] of Object.entries(to)) {
    const offset = (from[name] ?? identity(name)) - target;
    pose[name] = target + springAt(offset, speed[name] ?? 0, t / 1000, spring.options).offset;
  }
  return pose;
}

/** Where a kick with no `rest` settles: an `add` lane's neutral, or where a `replace` lane's key began. */
function kickRest(mode: LaneMode, name: string, began: number): number {
  switch (mode) {
    case "add":
      return identity(name);
    case "replace":
      return began;
  }
}

const springToPrepared = memo((params: SpringToParams) => ({
  spring: prepared("springTo", params, params.to),
  targets: shortWay("springTo", params),
}));

/** Springs each property of `to` there, from where it is and as fast as it is moving. */
export const springTo: Move<SpringToParams> = (t, start, params) => {
  const { spring, targets } = springToPrepared(params);
  return settle(t, start.pose, start.speed, targets(start), spring);
};

/** A kick's spring, and per start where each kicked property begins, how fast, and where it settles. */
const kicked = memo((params: KickParams) => {
  const spring = prepared("kick", params, params.speed);
  const legs = memo((start: Start) => {
    const speed: Pose = {};
    const from: Pose = {};
    const to: Pose = {};
    for (const [name, added] of Object.entries(params.speed)) {
      const began = start.pose[name] ?? identity(name);
      speed[name] = (start.speed[name] ?? 0) + added;
      from[name] = began;
      to[name] = params.rest?.[name] ?? kickRest(start.mode, name, began);
    }
    checkFinite("kick", to);
    return { speed, from, to };
  });
  return { spring, legs };
});

/** Adds `speed` to each named property's speed and springs it to `rest`: its identity in an `add`
 * lane, where it began in a `replace` lane. A knock that rings and settles. */
export const kick: Move<KickParams> = (t, start, params) => {
  const { spring, legs } = kicked(params);
  const { from, speed, to } = legs(start);
  return settle(t, from, speed, to, spring);
};

const shiftPrepared = memo((params: ShiftParams) => {
  const targets: Pose = {};
  for (const name of SHIFTED) {
    const by = params.by[name];
    if (by !== undefined) targets[name] = by;
  }
  return prepared("shift", params, targets);
});

/** Adds `by` to `x` and `y` at the start and springs each back to 0, keeping the speed it had. */
export const shift: Move<ShiftParams> = (t, start, params) => {
  const from: Pose = {};
  const to: Pose = {};
  for (const name of SHIFTED) {
    const by = params.by[name];
    if (by === undefined) continue;
    from[name] = (start.pose[name] ?? 0) + by;
    to[name] = 0;
  }
  return settle(t, from, start.speed, to, shiftPrepared(params));
};
