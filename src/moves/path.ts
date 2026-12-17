import type { Move, Pose } from "../core/index.ts";
import { checkFinite, checkMs } from "./check.ts";
import { ease as curves, type Ease } from "./math/ease.ts";
import { clamp } from "./math/numbers.ts";
import { memo } from "./memo.ts";
import { arcLength } from "./path/arc-length.ts";
import { pathFrom, type Cubic } from "./path/path-data.ts";

export type { Cubic } from "./path/path-data.ts";

const HEADING_STEPS = 64;

/** The tangent's heading in degrees at `t` (down is 90); the chord's when the tangent vanishes. */
function headingOf(c: Cubic, t: number): number {
  const slope = slopeOf(c, t);
  const radians =
    slope.dx === 0 && slope.dy === 0
      ? Math.atan2(c.y3 - c.y0, c.x3 - c.x0)
      : Math.atan2(slope.dy, slope.dx);
  return (radians * 180) / Math.PI;
}

/** `heading` plus the whole turns that bring it within 180 degrees of `near`. */
function nearestTurn(heading: number, near: number): number {
  return heading + 360 * Math.round((near - heading) / 360);
}

/** A sampled point and tangent heading (degrees, down is 90, never wrapping at ±180) along a `Path`. */
export interface PathSample {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
}

/** A path of cubic Béziers with its arc-length table built once, passed to `along`. */
export interface Path {
  /** Total sampled length of the path in its own units. */
  readonly length: number;
  /** Point and heading (degrees, down is 90) at share `u` in `[0, 1]` of the path's length. */
  readonly sample: (u: number) => PathSample;
}

export interface AlongParams {
  /** The path to travel, built with `path()`. */
  readonly path: Path;
  /** How long it takes, in the run's time units; above 0. */
  readonly ms: number;
  /** Curve applied to progress; default `ease.linear`. */
  readonly ease?: Ease;
  /** Whether to turn `rotate` by the heading change since the path's start; default false. */
  readonly rotate?: boolean;
}

function pointOf(c: Cubic, t: number): { readonly x: number; readonly y: number } {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return {
    x: a * c.x0 + b * c.x1 + d * c.x2 + e * c.x3,
    y: a * c.y0 + b * c.y1 + d * c.y2 + e * c.y3,
  };
}

function slopeOf(c: Cubic, t: number): { readonly dx: number; readonly dy: number } {
  const u = 1 - t;
  const a = 3 * u * u;
  const b = 6 * u * t;
  const d = 3 * t * t;
  return {
    dx: a * (c.x1 - c.x0) + b * (c.x2 - c.x1) + d * (c.x3 - c.x2),
    dy: a * (c.y1 - c.y0) + b * (c.y2 - c.y1) + d * (c.y3 - c.y2),
  };
}

/** Reads SVG path data or cubic Béziers and builds the arc-length table once for `along`.
 * Throws a `RangeError` for malformed data, an empty path, or more than one subpath. */
export function path(data: string | readonly Cubic[]): Path {
  let segments: readonly Cubic[];
  if (typeof data === "string") {
    const read = pathFrom(data);
    if (read.error !== undefined) throw new RangeError(`path: ${read.error}.`);
    if (read.outlines.length === 0) throw new RangeError("path: the path has no segments.");
    if (read.outlines.length > 1) throw new RangeError("path: expected a single subpath.");
    segments = read.outlines[0] ?? [];
  } else {
    segments = [...data];
  }
  if (segments.length === 0) throw new RangeError("path: the path has no segments.");
  for (const c of segments) {
    checkFinite("path", {
      x0: c.x0,
      y0: c.y0,
      x1: c.x1,
      y1: c.y1,
      x2: c.x2,
      y2: c.y2,
      x3: c.x3,
      y3: c.y3,
    });
  }
  const arc = arcLength(segments.length, (index, t) => {
    const c = segments[index];
    if (c === undefined) throw new RangeError("path: the path has no segments.");
    const p = pointOf(c, t);
    return [p.x, p.y];
  });
  // Headings at even t in every segment, however short, unwrapped so they never step by 360 at ±180.
  const turns: number[] = [];
  segments.forEach((cubic, segment) => {
    for (let i = 0; i <= HEADING_STEPS; i += 1) {
      const heading = headingOf(cubic, i / HEADING_STEPS);
      const before = turns[segment * (HEADING_STEPS + 1) + i - 1];
      turns.push(before === undefined ? heading : nearestTurn(heading, before));
    }
  });
  const sample = (share: number): PathSample => {
    const { segment, t } = arc.locate(clamp(share, 0, 1) * arc.total);
    const cubic = segments[segment];
    if (cubic === undefined) throw new RangeError("path: the path has no segments.");
    const point = pointOf(cubic, t);
    const heading = headingOf(cubic, t);
    const before = turns[segment * (HEADING_STEPS + 1) + Math.floor(t * HEADING_STEPS)] ?? heading;
    return { x: point.x, y: point.y, heading: nearestTurn(heading, before) };
  };
  return { length: arc.total, sample };
}

const firstOf = memo((travelled: Path) => travelled.sample(0));

/** Travels `path`'s shape from the element's current pose at even speed over `ms`, optionally
 * turning `rotate` by the heading change since the path's start. */
export const along: Move<AlongParams> = (t, start, params) => {
  checkMs("along", params.ms);
  if (t >= params.ms + 1) return null;
  const u = (params.ease ?? curves.linear)(clamp(t / params.ms, 0, 1));
  checkFinite("along", { u });
  const first = firstOf(params.path);
  const here = params.path.sample(u);
  const pose: Pose = {
    x: (start.pose.x ?? 0) + (here.x - first.x),
    y: (start.pose.y ?? 0) + (here.y - first.y),
  };
  if (params.rotate) pose.rotate = (start.pose.rotate ?? 0) + (here.heading - first.heading);
  return pose;
};
