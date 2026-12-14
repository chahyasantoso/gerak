import { describe, expect, it } from "vitest";
import type { Move, Pose, Start, World } from "../../src/core/index.ts";
import { ease } from "../../src/moves/math/ease.ts";
import { along, path, type Cubic } from "../../src/moves/path.ts";

const NO_WORLD: World = {
  poseOf: () => {
    throw new Error("along reads no other element");
  },
};

function start(pose: Pose, speed: Pose = {}): Start {
  return { at: 0, pose, speed, mode: "replace" };
}

function at<P>(move: Move<P>, t: number, from: Start, params: P): Pose {
  const pose = move(t, from, params, NO_WORLD);
  if (pose === null) throw new Error(`the move returned null at ${t}`);
  return pose;
}

const cubic = (
  p: readonly [number, number, number, number, number, number, number, number],
): Cubic => ({
  x0: p[0],
  y0: p[1],
  x1: p[2],
  y1: p[3],
  x2: p[4],
  y2: p[5],
  x3: p[6],
  y3: p[7],
});

const sCurve: readonly Cubic[] = [
  cubic([0, 0, 0, 100, 100, 100, 100, 200]),
  cubic([100, 200, 100, 300, 300, 300, 300, 400]),
];

describe("path", () => {
  it("refuses empty, lone-move, malformed, and multi-subpath data", () => {
    expect(() => path("")).toThrow(RangeError);
    expect(() => path("   ")).toThrow(RangeError);
    expect(() => path("M 5 5")).toThrow(RangeError);
    expect(() => path("M 0 0 L 10 0 X")).toThrow(RangeError);
    expect(() => path("L 10 0")).toThrow(RangeError);
    expect(() => path("M 0 0 A 5 5 0 2 0 10 0")).toThrow(RangeError);
    expect(() => path("M 0 0 L 10")).toThrow(RangeError);
    expect(() => path("M 0 0 L 10 0 L 10 10 Z M 20 20 L 30 20")).toThrow(RangeError);
    expect(() => path([])).toThrow(RangeError);
    expect(() => path("M 3 3 A 5 5 0 0 1 3 3")).toThrow(RangeError);
  });

  it("refuses cubics with non-finite coordinates", () => {
    expect(() => path([cubic([0, 0, Number.NaN, 0, 5, 0, 10, 0])])).toThrow(RangeError);
  });

  it("reads every SVG command (absolute and relative)", () => {
    const d =
      "M 0 0 L 10 0 l 10 0 H 30 h 10 V 10 v 10 " +
      "C 40 25 45 30 50 30 c 5 0 10 5 10 10 " +
      "S 65 50 70 50 s 5 10 10 10 " +
      "Q 85 60 90 65 q 5 5 10 5 " +
      "T 110 75 t 10 5 " +
      "A 10 10 0 0 1 130 80 a 10 10 0 0 0 10 10 Z";
    const p = path(d);
    expect(p.length).toBeGreaterThan(100);
    const from = start({ x: 5, y: 7 });
    expect(at(along, 0, from, { path: p, ms: 100 })).toEqual({ x: 5, y: 7 });
    const end = at(along, 100, from, { path: p, ms: 100 });
    expect(end.x).toBeCloseTo(5, 6);
    expect(end.y).toBeCloseTo(7, 6);
  });

  it("handles zero-radius arc as a line and full circle as two half arcs", () => {
    const lineArc = path("M 0 0 A 0 4 0 0 1 9 0");
    expect(lineArc.length).toBeCloseTo(9, 6);
    const end = at(along, 100, start({ x: 0, y: 0 }), { path: lineArc, ms: 100 });
    expect(end.x).toBeCloseTo(9, 6);
    expect(end.y).toBeCloseTo(0, 6);

    const circle = path("M 10 0 A 10 10 0 0 1 -10 0 A 10 10 0 0 1 10 0");
    expect(circle.length).toBeCloseTo(2 * Math.PI * 10, 1);
    const closed = at(along, 100, start({ x: 0, y: 0 }), { path: circle, ms: 100 });
    expect(closed.x).toBeCloseTo(0, 5);
    expect(closed.y).toBeCloseTo(0, 5);
  });
});

describe("along", () => {
  const curve = path(sCurve);
  const from = start({ x: 0, y: 0 });

  it("hits the start at t = 0, ends at ms, holds 1 ms, and returns null from ms + 1", () => {
    expect(at(along, 0, from, { path: curve, ms: 200 })).toEqual({ x: 0, y: 0 });
    expect(at(along, -50, from, { path: curve, ms: 200 })).toEqual({ x: 0, y: 0 });
    const end = at(along, 200, from, { path: curve, ms: 200 });
    expect(end.x).toBeCloseTo(300, 9);
    expect(end.y).toBeCloseTo(400, 9);
    expect(at(along, 200.9, from, { path: curve, ms: 200 })).toEqual(end);
    expect(along(201, from, { path: curve, ms: 200 }, NO_WORLD)).toBeNull();
  });

  it("starts at start.pose with no jump when the path does not start at 0,0", () => {
    const offsetPath = path("M 50 80 L 150 120");
    const pose0 = start({ x: 10, y: 20 });
    expect(at(along, 0, pose0, { path: offsetPath, ms: 100 })).toEqual({ x: 10, y: 20 });
    const end = at(along, 100, pose0, { path: offsetPath, ms: 100 });
    expect(end.x).toBeCloseTo(110, 9);
    expect(end.y).toBeCloseTo(60, 9);
  });

  it("covers equal path length in equal time steps within 2%", () => {
    const points = Array.from({ length: 11 }, (_, i) =>
      at(along, i * 100, from, { path: curve, ms: 1000 }),
    );
    const lengths = points.slice(1).map((p, i) => {
      const q = points[i];
      return Math.hypot((p.x ?? 0) - (q?.x ?? 0), (p.y ?? 0) - (q?.y ?? 0));
    });
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    for (const length of lengths) expect(Math.abs(length - mean) / mean).toBeLessThan(0.02);
  });

  it("turns rotate by the heading change when rotate is true, and omits it otherwise", () => {
    const quarter = path("M 0 -100 A 100 100 0 0 1 100 0");
    const pose0 = start({ x: 10, y: 20, rotate: 30 });
    expect(at(along, 0, pose0, { path: quarter, ms: 100, rotate: true }).rotate).toBeCloseTo(30, 6);
    expect(at(along, 50, pose0, { path: quarter, ms: 100, rotate: true }).rotate).toBeCloseTo(
      75,
      1,
    );
    expect(at(along, 100, pose0, { path: quarter, ms: 100, rotate: true }).rotate).toBeCloseTo(
      120,
      6,
    );
    expect(at(along, 50, pose0, { path: quarter, ms: 100 }).rotate).toBeUndefined();
  });

  it("turns rotate smoothly through a whole circle, never stepping where the heading passes 180", () => {
    const circle = path("M 0 0 A 50 50 0 1 1 0 100 A 50 50 0 1 1 0 0");
    const turns = Array.from(
      { length: 401 },
      (_, i) => at(along, i, from, { path: circle, ms: 400, rotate: true }).rotate ?? Number.NaN,
    );
    for (let i = 1; i < turns.length; i += 1)
      expect(Math.abs((turns[i] ?? 0) - (turns[i - 1] ?? 0))).toBeLessThan(5);
    expect(Math.abs(turns[400] ?? 0)).toBeCloseTo(360, 0);
  });

  it("turns rotate by the corner's own angle at a short segment, never the long way round", () => {
    const hook = path("M 0 0 L 101 0 L 101 0.5 L 1 -1.25");
    const turns = Array.from(
      { length: 2001 },
      (_, i) => at(along, i, from, { path: hook, ms: 2000, rotate: true }).rotate ?? Number.NaN,
    );
    for (let i = 1; i < turns.length; i += 1)
      expect(Math.abs((turns[i] ?? 0) - (turns[i - 1] ?? 0))).toBeLessThan(92);
    expect(turns[2000]).toBeCloseTo(181, 0);
  });

  it("applies custom ease to the path share", () => {
    const straight = path("M 0 0 L 100 0");
    const mid = at(along, 50, from, { path: straight, ms: 100, ease: ease.quadIn });
    expect(mid.x).toBeCloseTo(25, 6);
  });

  it("refuses invalid ms", () => {
    expect(() => along(0, from, { path: curve, ms: 0 }, NO_WORLD)).toThrow(RangeError);
    expect(() => along(0, from, { path: curve, ms: -10 }, NO_WORLD)).toThrow(RangeError);
    expect(() => along(0, from, { path: curve, ms: Number.NaN }, NO_WORLD)).toThrow(RangeError);
  });
});
