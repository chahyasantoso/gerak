import { identity, type Move, type Pose } from "../core/index.ts";
import { checkFinite, checkMs } from "./check.ts";
import { ease as curves, type Ease } from "./math/ease.ts";
import { clamp, mix } from "./math/numbers.ts";
import { memo } from "./memo.ts";
import { shortWay } from "./turns.ts";

export interface EaseToParams {
  /** Where each named property goes. */
  readonly to: Pose;
  /** How long it takes, in ms; above 0. */
  readonly ms: number;
  /** A curve from `ease`, `backEase`, `springEase` or `cubicBezier`, or any (u) => number; default `ease.cubicInOut`. */
  readonly ease?: Ease;
  /** Keys that come round, each with its full turn (`{ rotate: 360 }`): they go to `to` the short way. */
  readonly wrap?: Pose;
}

export interface ArcParams {
  /** Where each named property goes; a `y` left out stays where it is, but the path still lifts. */
  readonly to: Pose;
  /** How long it takes, in ms; above 0. */
  readonly ms: number;
  /** How far the path's middle sits off the straight line toward negative `y`, in `y`'s units: up on the DOM; a
   * Three.js lift, `y` up, is a negative height. */
  readonly height: number;
}

export interface ThrowOutParams {
  /** Speed added to the element's own in x, in px per second. */
  readonly vx: number;
  /** Speed added to the element's own in y, in px per second; up is negative. */
  readonly vy: number;
  /** How long the throw lasts, in ms; above 0. */
  readonly ms: number;
  /** Pull down in px per second squared; default 1200. */
  readonly gravity?: number;
  /** Turn in degrees per second, added to the element's own; default none. */
  readonly spin?: number;
  /** Whether opacity falls to 0 over the throw; default true. */
  readonly fade?: boolean;
}

/** The share of the move done at `t`, or null once it has held its end for 1 ms. */
function shareAt(t: number, ms: number): number | null {
  return t >= ms + 1 ? null : clamp(t / ms, 0, 1);
}

const easeToChecked = memo((params: EaseToParams) => {
  checkMs("easeTo", params.ms);
  checkFinite("easeTo", params.to);
  return shortWay("easeTo", params);
});

/** Eases each property of `to` there over `ms`, from where it is; it sets its own speed. */
export const easeTo: Move<EaseToParams> = (t, start, params) => {
  const to = easeToChecked(params)(start);
  const u = shareAt(t, params.ms);
  if (u === null) return null;
  if (u === 1) return { ...to };
  const eased = (params.ease ?? curves.cubicInOut)(u);
  const pose: Pose = {};
  for (const [name, target] of Object.entries(to))
    pose[name] = mix(start.pose[name] ?? identity(name), target, eased);
  return pose;
};

const arcChecked = memo((params: ArcParams) => {
  checkMs("arc", params.ms);
  checkFinite("arc", { ...params.to, height: params.height });
  return params;
});

/** Travels to `to` over `ms` along a path lifted by `height`, leaving at the speed it had and arriving
 * at rest. It always moves `y`, so it takes `y` over even when `to` has none. */
export const arc: Move<ArcParams> = (t, start, params) => {
  arcChecked(params);
  const u = shareAt(t, params.ms);
  if (u === null) return null;
  if (u === 1) return { ...params.to, y: params.to.y ?? start.pose.y ?? 0 };
  const seconds = params.ms / 1000;
  const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
  const h10 = u ** 3 - 2 * u ** 2 + u;
  const h01 = -2 * u ** 3 + 3 * u ** 2;
  const pose: Pose = {};
  const names = new Set([...Object.keys(params.to), "y"]);
  for (const name of names) {
    const from = start.pose[name] ?? identity(name);
    const target = params.to[name] ?? from;
    pose[name] = h00 * from + h10 * seconds * (start.speed[name] ?? 0) + h01 * target;
  }
  pose.y = (pose.y ?? 0) - params.height * 16 * u * u * (1 - u) * (1 - u);
  return pose;
};

const thrown = memo((params: ThrowOutParams) => {
  checkMs("throwOut", params.ms);
  const gravity = params.gravity ?? 1200;
  const spin = params.spin ?? 0;
  checkFinite("throwOut", { vx: params.vx, vy: params.vy, gravity, spin });
  return { gravity, spin };
});

/** Flies off from where it is with its own speed plus `vx`, `vy`, falling under gravity, turning by
 * `spin` and fading out, over `ms`: an exit for `remove`. */
export const throwOut: Move<ThrowOutParams> = (t, start, params) => {
  const { gravity, spin } = thrown(params);
  const u = shareAt(t, params.ms);
  if (u === null) return null;
  const s = (u * params.ms) / 1000;
  const pose: Pose = {
    x: (start.pose.x ?? 0) + ((start.speed.x ?? 0) + params.vx) * s,
    y: (start.pose.y ?? 0) + ((start.speed.y ?? 0) + params.vy) * s + 0.5 * gravity * s * s,
  };
  if (params.spin !== undefined)
    pose.rotate = (start.pose.rotate ?? 0) + ((start.speed.rotate ?? 0) + spin) * s;
  if (params.fade ?? true) pose.opacity = (start.pose.opacity ?? 1) * (1 - u);
  return pose;
};
