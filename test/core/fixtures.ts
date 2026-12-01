import type { Move, Pose } from "../../src/core/index.ts";

// Moves for the engine tests only; each carries its start pose and speed unless it says otherwise.

function read(pose: Pose, name: string, otherwise: number): number {
  const value = pose[name];
  return value === undefined ? otherwise : value;
}

/** A critically damped spring per property of `to`, carrying the start speed; null once settled. */
export const glide: Move<{ readonly to: Pose; readonly w?: number }> = (t, start, params) => {
  const w = params.w ?? 8;
  const s = t / 1000;
  const decay = Math.exp(-w * s);
  const pose: Pose = {};
  let settled = true;
  for (const [name, target] of Object.entries(params.to)) {
    const d0 = read(start.pose, name, target) - target;
    const v0 = read(start.speed, name, 0);
    const d = (d0 + (v0 + w * d0) * s) * decay;
    const v = (v0 - w * (v0 + w * d0) * s) * decay;
    pose[name] = target + d;
    if (Math.abs(d) > 0.001 || Math.abs(v) > 0.001) settled = false;
  }
  return t > 0 && settled ? null : pose;
};

/** A cubic from the start pose and speed to `to` at rest, over `ms`; null after `ms`. */
export const slide: Move<{ readonly to: Pose; readonly ms: number }> = (t, start, params) => {
  if (t > params.ms) return null;
  const u = t / params.ms;
  const seconds = params.ms / 1000;
  const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
  const h10 = u ** 3 - 2 * u ** 2 + u;
  const h01 = -2 * u ** 3 + 3 * u ** 2;
  const pose: Pose = {};
  for (const [name, target] of Object.entries(params.to)) {
    const p0 = read(start.pose, name, target);
    const v0 = read(start.speed, name, 0);
    pose[name] = h00 * p0 + h10 * seconds * v0 + h01 * target;
  }
  return pose;
};

/** A throw in x and y that sets its own speed and falls under `g`; null after `ms`. */
export const toss: Move<{
  readonly vx: number;
  readonly vy: number;
  readonly g: number;
  readonly ms: number;
}> = (t, start, params) => {
  if (t > params.ms) return null;
  const s = t / 1000;
  return {
    x: read(start.pose, "x", 0) + params.vx * s,
    y: read(start.pose, "y", 0) + params.vy * s + 0.5 * params.g * s * s,
  };
};

/** A sine in x around 0, for an `add` lane; it never ends. */
export const shake: Move<{ readonly amp: number; readonly period: number }> = (
  t,
  _start,
  params,
) => ({
  x: params.amp * Math.sin((2 * Math.PI * t) / params.period),
});

/** The same pose at every time; it never ends. */
export const hold: Move<{ readonly pose: Pose }> = (_t, _start, params) => ({ ...params.pose });

/** x moves on from the start pose by `rate` per ms of the run's own time; it never ends. */
export const tick: Move<{ readonly rate: number }> = (t, start, params) => ({
  x: read(start.pose, "x", 0) + params.rate * t,
});

/** x is the run's time itself, for a run on a value; null once the time passes `until`. */
export const follow: Move<{ readonly until: number }> = (t, _start, params) =>
  t > params.until ? null : { x: t };

/** Sits on `target`'s pose plus `offset`, in x and y, at every time; it never ends. */
export const shadow: Move<{ readonly target: { readonly id: number }; readonly offset: Pose }> = (
  t,
  start,
  params,
  world,
) => {
  const lead = world.poseOf(params.target, start.at + t);
  return {
    x: read(lead, "x", 0) + read(params.offset, "x", 0),
    y: read(lead, "y", 0) + read(params.offset, "y", 0),
  };
};

/** As `shadow`, then lets go: null after `ms`. */
export const carry: Move<{
  readonly target: { readonly id: number };
  readonly offset: Pose;
  readonly ms: number;
}> = (t, start, params, world) => (t > params.ms ? null : shadow(t, start, params, world));

/** Opacity from the start pose down to 0 over `ms`; null after `ms`. */
export const fade: Move<{ readonly ms: number }> = (t, start, params) => {
  if (t > params.ms) return null;
  return { opacity: read(start.pose, "opacity", 1) * (1 - t / params.ms) };
};
