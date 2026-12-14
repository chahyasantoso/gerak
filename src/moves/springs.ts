import { identity, type LaneMode, type Move, type Pose } from "../core/index.ts";
import { checkFinite } from "./check.ts";
import {
  SPRING_DAMPING,
  SPRING_STIFFNESS,
  spring,
  springLanding,
  type SpringOptions,
} from "./math/spring.ts";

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

function optionsOf(name: string, params: SpringParams, targets: Pose): SpringOptions {
  const options = {
    stiffness: params.stiffness ?? SPRING_STIFFNESS,
    damping: params.damping ?? SPRING_DAMPING,
  };
  checkFinite(name, { ...targets, ...options });
  if (!(options.stiffness > 0) || !(options.damping > 0))
    throw new RangeError(`${name}: stiffness and damping must be above 0.`);
  return options;
}

/** Each property springs from `from` at `speed` to `to`; it lands on `to` exactly once its motion
 * is below a ten-thousandth of its size, holds there 1 ms, and then returns null. */
function settle(t: number, from: Pose, speed: Pose, to: Pose, options: SpringOptions): Pose | null {
  let end = 0;
  for (const [name, target] of Object.entries(to)) {
    const offset = (from[name] ?? identity(name)) - target;
    end = Math.max(end, springLanding(offset, speed[name] ?? 0, options));
  }
  if (t >= end + 1) return null;
  if (t >= end) return { ...to };
  const pose: Pose = {};
  for (const [name, target] of Object.entries(to)) {
    const offset = (from[name] ?? identity(name)) - target;
    pose[name] = target + spring(offset, speed[name] ?? 0, t / 1000, options).offset;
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

/** Springs each property of `to` there, from where it is and as fast as it is moving. */
export const springTo: Move<SpringToParams> = (t, start, params) =>
  settle(t, start.pose, start.speed, params.to, optionsOf("springTo", params, params.to));

/** Adds `speed` to each named property's speed and springs it to `rest`: its identity in an `add`
 * lane, where it began in a `replace` lane. A knock that rings and settles. */
export const kick: Move<KickParams> = (t, start, params) => {
  const speed: Pose = {};
  const from: Pose = {};
  const to: Pose = {};
  for (const [name, added] of Object.entries(params.speed)) {
    const began = start.pose[name] ?? identity(name);
    speed[name] = (start.speed[name] ?? 0) + added;
    from[name] = began;
    to[name] = params.rest?.[name] ?? kickRest(start.mode, name, began);
  }
  const options = optionsOf("kick", params, params.speed);
  checkFinite("kick", to);
  return settle(t, from, speed, to, options);
};

/** Adds `by` to `x` and `y` at the start and springs each back to 0, keeping the speed it had. */
export const shift: Move<ShiftParams> = (t, start, params) => {
  const from: Pose = {};
  const to: Pose = {};
  const targets: Pose = {};
  if (params.by.x !== undefined) {
    targets.x = params.by.x;
    from.x = (start.pose.x ?? 0) + params.by.x;
    to.x = 0;
  }
  if (params.by.y !== undefined) {
    targets.y = params.by.y;
    from.y = (start.pose.y ?? 0) + params.by.y;
    to.y = 0;
  }
  return settle(t, from, start.speed, to, optionsOf("shift", params, targets));
};
