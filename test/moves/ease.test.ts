import { describe, expect, it } from "vitest";
import type { Start, World } from "../../src/core/index.ts";
import { cubicBezier, easeTo, type Ease } from "../../src/moves/index.ts";

/** One coordinate of a cubic Bézier with P0 = 0 and P3 = 1, in Bernstein form. */
function bezier(p1: number, p2: number, t: number): number {
  const s = 1 - t;
  return 3 * s * s * t * p1 + 3 * s * t * t * p2 + t * t * t;
}

/** Reference: bisect t so x(t) = u over [0, 1] for 100 steps, then return y(t); 0 at 0 and 1 at 1 as CSS does. */
function reference(x1: number, y1: number, x2: number, y2: number): Ease {
  return (u) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      if (bezier(x1, x2, mid) < u) lo = mid;
      else hi = mid;
    }
    return bezier(y1, y2, (lo + hi) / 2);
  };
}

const XS = [0, 0.1, 0.25, 0.42, 0.58, 0.75, 0.9, 1];
const YS = [-0.6, 0, 0.1, 0.5, 1, 1.6];

describe("E65: cubicBezier matches CSS cubic-bezier()", () => {
  it("matches the reference within 1e-4 over a grid of control points", () => {
    let index = 0;
    let curves = 0;
    let worst = 0;
    for (const x1 of XS)
      for (const x2 of XS)
        for (const y1 of YS)
          for (const y2 of YS) {
            index += 1;
            if (index % 4 !== 0) continue;
            curves += 1;
            const curve = cubicBezier(x1, y1, x2, y2);
            const ref = reference(x1, y1, x2, y2);
            for (let k = 0; k <= 100; k++) {
              const u = k / 100;
              worst = Math.max(worst, Math.abs(curve(u) - ref(u)));
            }
          }
    expect(curves).toBeGreaterThanOrEqual(300);
    expect(worst).toBeLessThan(1e-4);
  });

  it("matches the CSS ease and linear keywords", () => {
    const ease = cubicBezier(0.25, 0.1, 0.25, 1);
    expect(ease(0.5)).toBeCloseTo(0.8024033877399112, 4);
    const linear = cubicBezier(0, 0, 1, 1);
    for (let k = 0; k <= 100; k++) expect(linear(k / 100)).toBeCloseTo(k / 100, 9);
  });

  it("is 0 at 0 and 1 at 1", () => {
    const curve = cubicBezier(0.42, 1.6, 0.58, -0.6);
    expect(curve(0)).toBe(0);
    expect(curve(1)).toBe(1);
    expect(curve(-1)).toBe(0);
    expect(curve(2)).toBe(1);
  });

  it("throws a RangeError for x outside [0, 1] or not a number", () => {
    expect(() => cubicBezier(-0.1, 0, 1, 1)).toThrow(RangeError);
    expect(() => cubicBezier(0, 0, 1.2, 1)).toThrow(RangeError);
    expect(() => cubicBezier(Number.NaN, 0, 0.5, 1)).toThrow(RangeError);
    expect(() => cubicBezier(0.2, Number.NaN, 0.2, 1)).toThrow(RangeError);
  });

  it("works as easeTo's ease", () => {
    const curve = cubicBezier(0.42, 0, 0.58, 1.6);
    const from: Start = { at: 0, pose: { x: 0 }, speed: {}, mode: "replace" };
    const world: World = {
      poseOf: () => {
        throw new Error("easeTo reads no other element");
      },
    };
    const pose = easeTo(200, from, { to: { x: 80 }, ms: 400, ease: curve }, world);
    expect(pose?.x).toBeCloseTo(80 * reference(0.42, 0, 0.58, 1.6)(0.5), 4);
  });
});
