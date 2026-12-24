import { identity, type Pose, type Start } from "../core/index.ts";
import { nearestTurn } from "./math/numbers.ts";
import { memo } from "./memo.ts";

interface Wrapped {
  readonly to: Pose;
  readonly wrap?: Pose;
}

/** Per start, `to` with each key of `wrap` moved by whole turns to the place nearest to where it starts. */
export function shortWay(name: string, { to, wrap }: Wrapped): (start: Start) => Pose {
  if (wrap === undefined) return () => to;
  for (const [key, turn] of Object.entries(wrap))
    if (!(turn > 0 && Number.isFinite(turn)))
      throw new RangeError(`${name}: wrap.${key} must be a finite number above 0.`);
  return memo((start: Start) => {
    const near: Pose = {};
    for (const [key, target] of Object.entries(to)) {
      const turn = wrap[key];
      const from = start.pose[key] ?? identity(key);
      near[key] = turn === undefined ? target : nearestTurn(from, target, turn);
    }
    return near;
  });
}
