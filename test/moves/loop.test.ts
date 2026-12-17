import { describe, expect, it } from "vitest";
import type { Move, Pose, Start, World } from "../../src/core/index.ts";
import { wrap } from "../../src/moves/math/numbers.ts";
import { loop, oscillate } from "../../src/moves/periodic.ts";
import { easeTo } from "../../src/moves/timed.ts";

const NO_WORLD: World = {
  poseOf: () => {
    throw new Error("these moves read no other element");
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

describe("wrap", () => {
  it("wraps positive, zero, and negative times into [0, ms)", () => {
    expect(wrap(0, 1000)).toBe(0);
    expect(wrap(250, 1000)).toBe(250);
    expect(wrap(1000, 1000)).toBe(0);
    expect(wrap(3250, 1000)).toBe(250);
    expect(wrap(-250, 1000)).toBe(750);
    expect(wrap(-1000, 1000)).toBe(0);
  });
});

describe("oscillate", () => {
  const from = start({ x: 10, y: -5 });
  const params = { by: { x: 20, y: 12 }, ms: 1000 };

  it("equals start at t = 0 with phase 0", () => {
    expect(at(oscillate, 0, from, params)).toEqual({ x: 10, y: -5 });
  });

  it("gives bit-identical poses at t and t + 3 * ms", () => {
    for (const t of [0, 137, 250, 619, 999]) {
      const a = at(oscillate, t, from, params);
      const b = at(oscillate, t + 3 * params.ms, from, params);
      expect(b.x).toBe(a.x);
      expect(b.y).toBe(a.y);
    }
  });

  it("swings by its peak at quarter and three-quarter period, and supports phase", () => {
    expect(at(oscillate, 250, from, params).x).toBeCloseTo(30, 12);
    expect(at(oscillate, 750, from, params).x).toBeCloseTo(-10, 12);
    expect(at(oscillate, 0, from, { ...params, phase: 0.25, fromRest: false }).x).toBeCloseTo(
      30,
      12,
    );
  });

  it("E98: with a phase, starts at the start pose and joins the phased swing a quarter period in", () => {
    const phased = { ...params, phase: 0.25 };
    expect(at(oscillate, 0, from, phased)).toEqual({ x: 10, y: -5 });
    for (const t of [250, 400, 777]) {
      expect(at(oscillate, t, from, phased)).toEqual(
        at(oscillate, t, from, { ...phased, fromRest: false }),
      );
    }
    let previous = at(oscillate, 0, from, phased).x ?? 0;
    for (let t = 1; t <= 250; t += 1) {
      const x = at(oscillate, t, from, phased).x ?? 0;
      expect(Math.abs(x - previous)).toBeLessThan(0.5);
      previous = x;
    }
  });

  it("E98: leaves a swing with no phase as it was", () => {
    for (const t of [0, 10, 100, 249]) {
      expect(at(oscillate, t, from, params)).toEqual(
        at(oscillate, t, from, { ...params, fromRest: false }),
      );
    }
  });

  it("swings around 0 when start has no value for a property", () => {
    expect(at(oscillate, 250, start({}), { by: { x: 15 }, ms: 1000 }).x).toBeCloseTo(15, 12);
  });

  it("refuses bad ms or non-finite numbers", () => {
    expect(() => oscillate(0, from, { by: { x: 10 }, ms: 0 }, NO_WORLD)).toThrow(RangeError);
    expect(() => oscillate(0, from, { by: { x: Number.NaN }, ms: 1000 }, NO_WORLD)).toThrow(
      RangeError,
    );
    expect(() =>
      oscillate(0, from, { by: { x: 10 }, ms: 1000, phase: Number.POSITIVE_INFINITY }, NO_WORLD),
    ).toThrow(RangeError);
  });
});

describe("loop", () => {
  const from = start({ x: 0 });
  const looped = loop(easeTo, { ms: 500 });
  const params = { to: { x: 100 }, ms: 500 };

  it("gives bit-identical poses at t and t + 3 * ms", () => {
    for (const t of [0, 73, 250, 499]) {
      const a = at(looped, t, from, params);
      const b = at(looped, t + 3 * 500, from, params);
      expect(b.x).toBe(a.x);
    }
  });

  it("E97: holds the inner move's last pose from where it ends until the next round", () => {
    const shortLoop = loop(easeTo, { ms: 500 });
    const shortParams = { to: { x: 100 }, ms: 400 };
    const held = at(shortLoop, 450, from, shortParams);
    expect(held.x).toBeCloseTo(100, 9);
    expect(at(shortLoop, 499, from, shortParams)).toEqual(held);
    expect(at(shortLoop, 450 + 3 * 500, from, shortParams)).toEqual(held);
    expect(at(shortLoop, 500, from, shortParams).x).toBe(0);
  });

  it("E97: holds a move that ends at once, and throws for one that gives no pose at its start", () => {
    const gone: Move<null> = () => null;
    expect(() => loop(gone, { ms: 500 })(100, from, null, NO_WORLD)).toThrow(RangeError);
    const blink: Move<null> = (t) => (t > 0 ? null : { x: 7 });
    expect(at(loop(blink, { ms: 500 }), 300, from, null)).toEqual({ x: 7 });
  });

  it("refuses ms that is not above 0", () => {
    expect(() => loop(easeTo, { ms: 0 })).toThrow(RangeError);
    expect(() => loop(easeTo, { ms: -10 })).toThrow(RangeError);
    expect(() => loop(easeTo, { ms: Number.NaN })).toThrow(RangeError);
  });
});
