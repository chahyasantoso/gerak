import { describe, expect, it } from "vitest";
import type { Move, Pose, Start, World } from "../../src/core/index.ts";
import { keyframes } from "../../src/moves/keyframes.ts";
import { ease } from "../../src/moves/math/ease.ts";

const NO_WORLD: World = {
  poseOf: () => {
    throw new Error("keyframes reads no other element");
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

describe("keyframes", () => {
  it("reaches each stop's `to` at its `at` and eases linearly by default", () => {
    const from = start({ x: 0, y: 10 });
    const params = {
      stops: [
        { at: 100, to: { x: 100, y: 30 } },
        { at: 300, to: { x: 200, y: 10 } },
      ],
    };

    expect(at(keyframes, 0, from, params)).toEqual({ x: 0, y: 10 });
    expect(at(keyframes, 50, from, params)).toEqual({ x: 50, y: 20 });
    expect(at(keyframes, 100, from, params)).toEqual({ x: 100, y: 30 });
    expect(at(keyframes, 200, from, params)).toEqual({ x: 150, y: 20 });
    expect(at(keyframes, 300, from, params)).toEqual({ x: 200, y: 10 });
  });

  it("eases between stops with each stop's ease", () => {
    const from = start({ x: 0 });
    const params = {
      stops: [
        { at: 100, to: { x: 100 }, ease: ease.quadIn },
        { at: 200, to: { x: 200 }, ease: ease.cubicOut },
      ],
    };

    expect(at(keyframes, 50, from, params).x).toBeCloseTo(100 * ease.quadIn(0.5), 9);
    expect(at(keyframes, 150, from, params).x).toBeCloseTo(100 + 100 * ease.cubicOut(0.5), 9);
  });

  it("holds a property that a stop leaves out", () => {
    const from = start({ x: 0, y: 0 });
    const params = {
      stops: [
        { at: 100, to: { x: 100, y: 40 } },
        { at: 200, to: { x: 200 } },
        { at: 300, to: { x: 300, y: 140 } },
      ],
    };

    expect(at(keyframes, 150, from, params)).toEqual({ x: 150, y: 40 });
    expect(at(keyframes, 200, from, params)).toEqual({ x: 200, y: 40 });
    expect(at(keyframes, 250, from, params)).toEqual({ x: 250, y: 90 });
    expect(at(keyframes, 300, from, params)).toEqual({ x: 300, y: 140 });
  });

  it("starts a property absent from start.pose from its identity", () => {
    const from = start({ x: 0 });
    const params = {
      stops: [
        { at: 100, to: { x: 50 } },
        { at: 200, to: { x: 100, opacity: 0.4, y: 20 } },
        { at: 300, to: { opacity: 1 } },
      ],
    };

    expect(at(keyframes, 0, from, params)).toEqual({ x: 0, opacity: 1, y: 0 });
    expect(at(keyframes, 150, from, params)).toEqual({ x: 75, opacity: 0.7, y: 10 });
    expect(at(keyframes, 250, from, params)).toEqual({ x: 100, opacity: 0.7, y: 20 });
    expect(at(keyframes, 300, from, params)).toEqual({ x: 100, opacity: 1, y: 20 });
  });

  it("holds the last values until last.at + 1, then returns null", () => {
    const from = start({ x: 0, y: 0 });
    const params = {
      stops: [
        { at: 100, to: { x: 10, y: 20 } },
        { at: 200, to: { x: 50 } },
      ],
    };

    expect(at(keyframes, 200, from, params)).toEqual({ x: 50, y: 20 });
    expect(at(keyframes, 200.9, from, params)).toEqual({ x: 50, y: 20 });
    expect(keyframes(201, from, params, NO_WORLD)).toBeNull();
    expect(keyframes(500, from, params, NO_WORLD)).toBeNull();
  });

  it("handles equal consecutive `at` values as a step without dividing by zero", () => {
    const from = start({ x: 0 });
    const params = {
      stops: [
        { at: 100, to: { x: 50 } },
        { at: 100, to: { x: 200 } },
        { at: 200, to: { x: 300 } },
      ],
    };

    expect(at(keyframes, 50, from, params)).toEqual({ x: 25 });
    expect(at(keyframes, 100, from, params)).toEqual({ x: 200 });
    expect(at(keyframes, 150, from, params)).toEqual({ x: 250 });
  });

  it("handles a first stop at 0", () => {
    const from = start({ x: 0 });
    const params = {
      stops: [
        { at: 0, to: { x: 40 } },
        { at: 100, to: { x: 140 } },
      ],
    };

    expect(at(keyframes, 0, from, params)).toEqual({ x: 40 });
    expect(at(keyframes, 50, from, params)).toEqual({ x: 90 });
    expect(at(keyframes, 100, from, params)).toEqual({ x: 140 });
  });

  it("refuses bad stops with a RangeError on the first call", () => {
    const from = start({ x: 0 });

    expect(() => keyframes(0, from, { stops: [] }, NO_WORLD)).toThrow(RangeError);
    expect(() => keyframes(0, from, { stops: [{ at: -1, to: { x: 1 } }] }, NO_WORLD)).toThrow(
      RangeError,
    );
    expect(() =>
      keyframes(0, from, { stops: [{ at: Number.NaN, to: { x: 1 } }] }, NO_WORLD),
    ).toThrow(RangeError);
    expect(() =>
      keyframes(0, from, { stops: [{ at: Number.POSITIVE_INFINITY, to: { x: 1 } }] }, NO_WORLD),
    ).toThrow(RangeError);
    expect(() =>
      keyframes(
        0,
        from,
        {
          stops: [
            { at: 100, to: { x: 1 } },
            { at: 50, to: { x: 2 } },
          ],
        },
        NO_WORLD,
      ),
    ).toThrow(RangeError);
    expect(() =>
      keyframes(0, from, { stops: [{ at: 100, to: { x: Number.NaN } }] }, NO_WORLD),
    ).toThrow(RangeError);
    expect(() =>
      keyframes(0, from, { stops: [{ at: 100, to: { x: Number.POSITIVE_INFINITY } }] }, NO_WORLD),
    ).toThrow(RangeError);
  });
});

/** Reference monotone cubic from kite-reel's `curveEase` (`end: "moving"`). */
function referenceCurveEase(pts: readonly (readonly [number, number])[]): (u: number) => number {
  const n = pts.length;
  const X = pts.map((p) => p[0]);
  const Y = pts.map((p) => p[1]);
  const d: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((Y[i + 1]! - Y[i]!) / (X[i + 1]! - X[i]!));
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === n - 1) {
      m.push(i ? d[n - 2]! : 0);
      continue;
    }
    const h0 = X[i]! - X[i - 1]!;
    const h1 = X[i + 1]! - X[i]!;
    const w1 = 2 * h1 + h0;
    const w2 = h1 + 2 * h0;
    m.push(d[i - 1]! * d[i]! <= 0 ? 0 : (w1 + w2) / (w1 / d[i - 1]! + w2 / d[i]!));
  }
  const f = (s: number): number => {
    let i = 0;
    while (i < n - 2 && s > X[i + 1]!) i++;
    const h = X[i + 1]! - X[i]!;
    const u = Math.max(0, Math.min(1, (s - X[i]!) / h));
    const u2 = u * u;
    const u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * Y[i]! +
      (u3 - 2 * u2 + u) * h * m[i]! +
      (-2 * u3 + 3 * u2) * Y[i + 1]! +
      (u3 - u2) * h * m[i + 1]!
    );
  };
  return (u: number) => (f(X[0]! + u * (X[n - 1]! - X[0]!)) - Y[0]!) / (Y[n - 1]! - Y[0]!);
}

describe("E75: keyframes with smooth", () => {
  it("is C1 at every inner stop for 4+ unevenly spaced stops", () => {
    const from = start({ x: 0 });
    const params = {
      smooth: true as const,
      stops: [
        { at: 120, to: { x: 40 } },
        { at: 200, to: { x: 150 } },
        { at: 550, to: { x: 260 } },
        { at: 700, to: { x: 400 } },
      ],
    };
    const dt = 1e-4;
    for (const inner of [120, 200, 550]) {
      const left =
        (at(keyframes, inner, from, params).x! - at(keyframes, inner - dt, from, params).x!) / dt;
      const right =
        (at(keyframes, inner + dt, from, params).x! - at(keyframes, inner, from, params).x!) / dt;
      expect(Math.abs(left - right)).toBeLessThan(1e-3);
      expect(left).toBeGreaterThan(0);
    }
  });

  it("never leaves [min, max] of the two stops either side of each span, including non-monotone sequences", () => {
    const from = start({ x: 10 });
    const stops = [
      { at: 100, to: { x: 120 } },
      { at: 220, to: { x: 30 } },
      { at: 400, to: { x: 200 } },
      { at: 500, to: { x: 200 } },
      { at: 650, to: { x: 50 } },
    ];
    const params = { smooth: true as const, stops };
    const knots = [{ at: 0, x: 10 }, ...stops.map((s) => ({ at: s.at, x: s.to.x }))];
    for (let i = 0; i < knots.length - 1; i++) {
      const a = knots[i]!;
      const b = knots[i + 1]!;
      const lo = Math.min(a.x, b.x) - 1e-9;
      const hi = Math.max(a.x, b.x) + 1e-9;
      for (let step = 0; step <= 100; step++) {
        const t = a.at + ((b.at - a.at) * step) / 100;
        const val = at(keyframes, t, from, params).x!;
        expect(val).toBeGreaterThanOrEqual(lo);
        expect(val).toBeLessThanOrEqual(hi);
      }
    }
  });

  it("starts at rest, ends at rest for smooth: true, and ends at last secant slope for end: moving", () => {
    const from = start({ x: 0 });
    const stops = [
      { at: 100, to: { x: 50 } },
      { at: 300, to: { x: 250 } },
    ];
    const dt = 1e-4;

    const restParams = { smooth: true as const, stops };
    const startSlopeRest =
      (at(keyframes, dt, from, restParams).x! - at(keyframes, 0, from, restParams).x!) / dt;
    const endSlopeRest =
      (at(keyframes, 300, from, restParams).x! - at(keyframes, 300 - dt, from, restParams).x!) / dt;
    expect(Math.abs(startSlopeRest)).toBeLessThan(1e-3);
    expect(Math.abs(endSlopeRest)).toBeLessThan(1e-3);

    const movingParams = { smooth: { end: "moving" as const }, stops };
    const startSlopeMoving =
      (at(keyframes, dt, from, movingParams).x! - at(keyframes, 0, from, movingParams).x!) / dt;
    const endSlopeMoving =
      (at(keyframes, 300, from, movingParams).x! - at(keyframes, 300 - dt, from, movingParams).x!) /
      dt;
    const lastSecant = (250 - 50) / (300 - 100);
    expect(Math.abs(startSlopeMoving)).toBeLessThan(1e-3);
    expect(endSlopeMoving).toBeCloseTo(lastSecant, 3);
  });

  it("gives a key omitted from a middle stop no knot there", () => {
    const from = start({ x: 0, y: 0 });
    const combined = {
      smooth: true as const,
      stops: [
        { at: 100, to: { x: 50 } },
        { at: 200, to: { x: 150, y: 100 } },
        { at: 300, to: { x: 200 } },
        { at: 400, to: { x: 300, y: 200 } },
      ],
    };
    const yOnly = {
      smooth: true as const,
      stops: [
        { at: 200, to: { y: 100 } },
        { at: 400, to: { y: 200 } },
      ],
    };
    for (let t = 0; t <= 400; t += 20) {
      expect(at(keyframes, t, from, combined).y).toBeCloseTo(at(keyframes, t, from, yOnly).y!, 12);
    }
  });

  it("matches the kite reel curveEase reference within 1e-9 at every 1/60 s", () => {
    const pts: readonly (readonly [number, number])[] = [
      [20, Math.log2(1.5)],
      [23.5, Math.log2(3.3)],
      [25, Math.log2(9.6)],
      [26, Math.log2(11)],
      [26.5, Math.log2(30)],
    ];
    const ref = referenceCurveEase(pts);
    const y0 = pts[0]![1];
    const yEnd = pts[pts.length - 1]![1];
    const from = start({ lz: y0 });
    const params = {
      smooth: { end: "moving" as const },
      stops: pts.slice(1).map(([s, v]) => ({ at: (s - 20) * 1000, to: { lz: v } })),
    };
    const totalMs = 6500;
    const frames = Math.round((totalMs / 1000) * 60);
    for (let f = 0; f <= frames; f++) {
      const t = (f * 1000) / 60;
      const u = t / totalMs;
      const expected = y0 + ref(u) * (yEnd - y0);
      expect(at(keyframes, t, from, params).lz).toBeCloseTo(expected, 9);
    }
  });

  it("throws RangeError with keyframes: prefix for stop.ease or duplicate at for same key", () => {
    const from = start({ x: 0 });
    expect(() =>
      keyframes(
        0,
        from,
        { smooth: true, stops: [{ at: 100, to: { x: 10 }, ease: ease.quadIn }] },
        NO_WORLD,
      ),
    ).toThrow(/^keyframes:/);
    expect(() =>
      keyframes(
        0,
        from,
        {
          smooth: true,
          stops: [
            { at: 100, to: { x: 10 } },
            { at: 100, to: { x: 20 } },
          ],
        },
        NO_WORLD,
      ),
    ).toThrow(/^keyframes:/);
    expect(() =>
      keyframes(
        0,
        from,
        {
          smooth: true,
          stops: [
            { at: 0, to: { x: 10 } },
            { at: 0, to: { x: 20 } },
          ],
        },
        NO_WORLD,
      ),
    ).toThrow(/^keyframes:/);
  });
});
