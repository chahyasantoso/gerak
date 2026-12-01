import type { Move, Pose } from "../core/index.ts";
import { checkFinite } from "./check.ts";
import { spring, springMemory, type SpringOptions } from "./math/spring.ts";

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
  /** Units per second added to each property's speed; the spring brings it back to where it began. */
  readonly speed: Pose;
}

const STIFFNESS = 170;
const DAMPING = 26;
const REST = 1e-4;

function optionsOf(name: string, params: SpringParams, targets: Pose): SpringOptions {
  const options = { stiffness: params.stiffness ?? STIFFNESS, damping: params.damping ?? DAMPING };
  checkFinite(name, { ...targets, ...options });
  if (!(options.stiffness > 0) || !(options.damping > 0))
    throw new RangeError(`${name}: stiffness and damping must be above 0.`);
  return options;
}

/** Each property springs from `from` at `speed` to `to`; it lands on `to` exactly once its motion
 * is below a ten-thousandth of its size, holds there 1 ms, and then returns null. */
function settle(t: number, from: Pose, speed: Pose, to: Pose, options: SpringOptions): Pose | null {
  const natural = Math.sqrt(options.stiffness);
  let size = 0;
  for (const [name, target] of Object.entries(to))
    size = Math.max(
      size,
      Math.abs((from[name] ?? target) - target),
      Math.abs(speed[name] ?? 0) / natural,
    );
  const end = size === 0 ? 0 : springMemory(options, REST) * 1000;
  if (t >= end + 1) return null;
  if (t >= end) return { ...to };
  const pose: Pose = {};
  for (const [name, target] of Object.entries(to)) {
    const offset = (from[name] ?? target) - target;
    pose[name] = target + spring(offset, speed[name] ?? 0, t / 1000, options).offset;
  }
  return pose;
}

/** Springs each property of `to` there, from where it is and as fast as it is moving. */
export const springTo: Move<SpringToParams> = (t, start, params) =>
  settle(t, start.pose, start.speed, params.to, optionsOf("springTo", params, params.to));

/** Adds `speed` to each named property's speed and springs it back to where it began: a knock
 * that rings and settles, for an `add` lane or on top of a pose at rest. */
export const kick: Move<KickParams> = (t, start, params) => {
  const speed: Pose = {};
  const home: Pose = {};
  for (const [name, added] of Object.entries(params.speed)) {
    speed[name] = (start.speed[name] ?? 0) + added;
    home[name] = start.pose[name] ?? 0;
  }
  return settle(t, home, speed, home, optionsOf("kick", params, params.speed));
};
