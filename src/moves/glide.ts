import { identity, type Move, type Pose, type Start } from "../core/index.ts";
import { checkFinite } from "./check.ts";
import { glideAt, glideLanding, glideReaches, landing, SLOWING } from "./math/glide.ts";
import { spring, springLanding, type SpringOptions } from "./math/spring.ts";
import { memo } from "./memo.ts";
import { prepared, settle, type SpringParams } from "./springs.ts";

/** The keys a pointer moves. */
const DRAGGED = ["x", "y"] as const;

export interface GlideParams extends SpringParams {
  /** The keys that glide; default `["x", "y"]`. */
  readonly props?: readonly string[];
  /** ms in which it loses about two thirds of its speed; above 0. More goes further. Default 325. */
  readonly slowing?: number;
  /** The lowest each named key may end at. A glide that runs past it springs back to it. */
  readonly min?: Pose;
  /** The highest each named key may end at. A glide that runs past it springs back to it. */
  readonly max?: Pose;
}

export interface SnapToParams extends SpringParams {
  /** For each key, the places it may land on, in any order. */
  readonly stops: Readonly<Record<string, readonly number[]>>;
  /** ms in which the glide that picks the stop loses about two thirds of its speed; more lets a throw skip more
   * stops. Default 325. */
  readonly slowing?: number;
}

/** One key's way: a glide until `turns`, when it has reached an edge, and from there a spring onto `to`. */
interface Leg {
  readonly from: number;
  readonly speed: number;
  readonly turns: number | undefined;
  readonly to: number;
  /** The time it lies still at `to`. */
  readonly lands: number;
}

interface Bounds {
  readonly min: number | undefined;
  readonly max: number | undefined;
}

/** The edge a key at `from` is past, or leaves by at once. */
function pastEdge(from: number, speed: number, { min, max }: Bounds): number | undefined {
  if (max !== undefined && (from > max || (from === max && speed > 0))) return max;
  if (min !== undefined && (from < min || (from === min && speed < 0))) return min;
  return undefined;
}

function legOf(
  from: number,
  speed: number,
  bounds: Bounds,
  slowing: number,
  options: SpringOptions,
): Leg {
  const past = pastEdge(from, speed, bounds);
  if (past !== undefined)
    return { from, speed, turns: 0, to: past, lands: springLanding(1, 0, options) };
  const edge = speed > 0 ? bounds.max : bounds.min;
  const turns = edge === undefined ? undefined : glideReaches(from, speed, edge, slowing);
  if (edge !== undefined && turns !== undefined)
    return { from, speed, turns, to: edge, lands: turns + springLanding(1, 0, options) };
  const to = landing(from, speed, { slowing });
  return { from, speed, turns: undefined, to, lands: to === from ? 0 : glideLanding(slowing) };
}

function legAt(leg: Leg, t: number, slowing: number, options: SpringOptions): number {
  if (t >= leg.lands) return leg.to;
  if (leg.turns === undefined || t < leg.turns) return glideAt(leg.from, leg.speed, t, slowing).at;
  const turned = glideAt(leg.from, leg.speed, leg.turns, slowing);
  const seconds = (t - leg.turns) / 1000;
  return leg.to + spring(turned.at - leg.to, turned.speed, seconds, options).offset;
}

const glided = memo((params: GlideParams) => {
  const { options } = prepared("glide", params, { ...params.min, ...params.max });
  const slowing = params.slowing ?? SLOWING;
  const props = params.props ?? DRAGGED;
  for (const name of props) {
    const { min, max } = { min: params.min?.[name], max: params.max?.[name] };
    if (min !== undefined && max !== undefined && min > max)
      throw new RangeError(`glide: min is above max for ${name}.`);
  }
  const legs = memo((start: Start) =>
    props.map((name) => {
      const bounds = { min: params.min?.[name], max: params.max?.[name] };
      const from = start.pose[name] ?? identity(name);
      return { name, leg: legOf(from, start.speed[name] ?? 0, bounds, slowing, options) };
    }),
  );
  return { options, slowing, legs };
});

/** Slides on at the speed each key had and slows to a stop, as a thrown thing on a table. Past `min` or `max` it
 * springs back to that edge. */
export const glide: Move<GlideParams> = (t, start, params) => {
  const { options, slowing, legs } = glided(params);
  const ways = legs(start);
  if (t >= Math.max(0, ...ways.map(({ leg }) => leg.lands)) + 1) return null;
  const pose: Pose = {};
  for (const { name, leg } of ways) pose[name] = legAt(leg, t, slowing, options);
  return pose;
};

const snapped = memo((params: SnapToParams) => {
  for (const [name, stops] of Object.entries(params.stops)) {
    if (stops.length === 0) throw new RangeError(`snapTo: ${name} has no stops.`);
    checkFinite("snapTo", Object.fromEntries(stops.map((stop, i) => [`${name} ${i}`, stop])));
  }
  const slowing = params.slowing ?? SLOWING;
  const targets = memo((start: Start) => {
    const to: Pose = {};
    for (const [name, stops] of Object.entries(params.stops))
      to[name] = landing(start.pose[name] ?? identity(name), start.speed[name] ?? 0, {
        slowing,
        stops,
      });
    return to;
  });
  return { spring: prepared("snapTo", params, {}), targets };
});

/** Springs each key of `stops` to the stop nearest to where a glide would end, at the speed it had: a flick goes to
 * the next one, a slow drop to the closest. */
export const snapTo: Move<SnapToParams> = (t, start, params) => {
  const { spring: feel, targets } = snapped(params);
  return settle(t, start.pose, start.speed, targets(start), feel);
};
