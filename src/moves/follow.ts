import { identity, type Move, type Pose } from "../core/index.ts";
import { restsAfter } from "../core/rests.ts";
import { checkFinite } from "./check.ts";
import { smoothstep } from "./math/numbers.ts";
import { memo } from "./memo.ts";

export interface FollowParams {
  /** The element to follow. */
  readonly target: { readonly id: number };
  /** Added to the target's pose, including any difference between the two elements' layout places. */
  readonly offset?: Pose;
  /** How long the catch takes, in ms; 0 or more. Default 200. */
  readonly ms?: number;
  /** The properties followed; default `x` and `y`. */
  readonly props?: readonly string[];
}

const caught = memo((params: FollowParams) => {
  const ms = params.ms ?? 200;
  const offset = params.offset ?? {};
  checkFinite("follow", { ms, ...offset });
  if (ms < 0) throw new RangeError("follow: ms must be 0 or more.");
  return { ms, offset };
});

/** Joins `target`'s pose plus `offset` over `ms`, from where the element is and as fast as it moves,
 * then stays on it through every re-aim of the target. It never ends, and once it has caught a still target the page
 * rests; for a clock run, not a value. */
export const follow: Move<FollowParams> = (t, start, params, world) => {
  const { ms, offset } = caught(params);
  const lead = world.poseOf(params.target, start.at + t);
  const share = smoothstep(ms === 0 || world.reduced === true ? 1 : Math.min(1, t / ms));
  const pose: Pose = {};
  for (const name of params.props ?? ["x", "y"]) {
    const goal = (lead[name] ?? identity(name)) + (offset[name] ?? 0);
    const own = (start.pose[name] ?? identity(name)) + ((start.speed[name] ?? 0) * t) / 1000;
    pose[name] = share === 1 ? goal : own + (goal - own) * share;
  }
  return pose;
};
restsAfter(follow, (params) => caught(params).ms);
