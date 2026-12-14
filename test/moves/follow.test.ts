import { describe, expect, it } from "vitest";
import type { Pose, Start, World } from "../../src/core/index.ts";
import { follow, springTo } from "../../src/moves/index.ts";
import {
  bench,
  drive,
  everyMs,
  largestSpeedStep,
  largestStep,
  read,
  track,
  type Node,
} from "../core/bench.ts";

/** A target moving right at 100 px per second from x 200, at y 50. */
const WORLD: World = { poseOf: (_element, time) => ({ x: 200 + time / 10, y: 50 }) };
const TARGET = { id: 0 };
const START: Start = {
  at: 1000,
  pose: { x: 0, y: 0 },
  speed: { x: 300, y: -100 },
  mode: "replace",
};

function pose(t: number, params: Parameters<typeof follow>[2]): Pose {
  const result = follow(t, START, params, WORLD);
  if (result === null) throw new Error("follow ended");
  return result;
}

describe("follow", () => {
  it("starts where the element is, as fast as it moves", () => {
    const params = { target: TARGET, ms: 300 };
    expect(pose(0, params)).toEqual({ x: 0, y: 0 });
    expect((pose(0.01, params).x ?? 0) * 100000).toBeCloseTo(300, -1);
    expect((pose(0.01, params).y ?? 0) * 100000).toBeCloseTo(-100, -1);
  });

  it("sits on the target plus offset once the catch is over, and never ends", () => {
    const params = { target: TARGET, ms: 300, offset: { x: 10, y: -24 } };
    expect(pose(300, params)).toEqual({ x: 200 + 1300 / 10 + 10, y: 26 });
    expect(pose(5000, params)).toEqual({ x: 200 + 6000 / 10 + 10, y: 26 });
  });

  it("follows only the properties it names", () => {
    expect(Object.keys(pose(400, { target: TARGET, props: ["y"] }))).toEqual(["y"]);
  });

  it("joins immediately when ms is 0 and matches target velocity at the end of the catch", () => {
    expect(pose(0, { target: TARGET, ms: 0, offset: { x: 10, y: -24 } })).toEqual({
      x: 310,
      y: 26,
    });
    const params = { target: TARGET, ms: 300, offset: { x: 10, y: -24 } };
    const before = pose(300 - 0.01, params);
    const end = pose(300, params);
    expect(((end.x ?? 0) - (before.x ?? 0)) * 100000).toBeCloseTo(100, 0);
    expect(((end.y ?? 0) - (before.y ?? 0)) * 100000).toBeCloseTo(0, 0);
  });

  it("refuses a catch time below 0 or numbers that are not finite", () => {
    expect(() => follow(0, START, { target: TARGET, ms: -1 }, WORLD)).toThrow(RangeError);
    expect(() => follow(0, START, { target: TARGET, offset: { x: Number.NaN } }, WORLD)).toThrow(
      RangeError,
    );
  });

  it("catches a moving leader on the engine with no pose or speed step, then stays on it", () => {
    const b = bench();
    const paddleNode: Node = { name: "paddle" };
    const ballNode: Node = { name: "ball" };
    const paddle = b.engine.element(paddleNode, { x: 0, y: 0 });
    const ball = b.engine.element(ballNode, { x: -40, y: -40 });
    const soft = { stiffness: 60, damping: 2 * Math.sqrt(60) };
    paddle.run(springTo, { to: { x: 60, y: 0 }, ...soft });
    ball.run(springTo, { to: { x: 20, y: 20 }, ...soft });
    const ms = everyMs(0, 1500);
    drive(
      b.clock,
      ms,
      new Map<number, () => void>([
        [100, () => ball.run(follow, { target: paddle, offset: { x: 0, y: -20 }, ms: 500 })],
        [700, () => paddle.run(springTo, { to: { x: -20, y: 30 }, ...soft })],
      ]),
    );
    for (const name of ["x", "y"]) {
      const values = track(b, ballNode, name, ms, { x: -40, y: -40 });
      expect(largestStep(values), name).toBeLessThan(0.5);
      expect(largestSpeedStep(values), name).toBeLessThan(0.02);
    }
    for (const time of [650, 900, 1500]) {
      expect(read(b, ballNode, "x", time, {})).toBe(read(b, paddleNode, "x", time, {}));
      expect(read(b, ballNode, "y", time, {})).toBe(read(b, paddleNode, "y", time, {}) - 20);
    }
  });
});
