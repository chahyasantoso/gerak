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
  return { at: 0, pose, speed };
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
