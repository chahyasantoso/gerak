import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Start,
  type World,
} from "../../src/core/index.ts";
import { shift } from "../../src/moves/index.ts";

const unusedWorld: World = {
  poseOf: () => {
    throw new Error("unused");
  },
};

describe("E33: shift springs an added offset back to 0", () => {
  it("starts at start.pose + by, keeps speed, lands on 0 and returns null", () => {
    const start: Start = {
      at: 0,
      pose: { x: 10, y: -5 },
      speed: { x: -40, y: 20 },
      mode: "replace",
    };
    const atZero = shift(0, start, { by: { x: 50, y: -30 } }, unusedWorld);
    expect(atZero).toEqual({ x: 60, y: -35 });

    const atMid = shift(100, start, { by: { x: 50, y: -30 } }, unusedWorld);
    expect(atMid).not.toBeNull();
    expect(Math.abs(atMid?.x ?? 0)).toBeLessThan(60);

    let landedAt = -1;
    let endedAt = -1;
    for (let t = 0; t <= 3000; t += 1) {
      const pose = shift(t, start, { by: { x: 50, y: -30 } }, unusedWorld);
      if (pose === null) {
        endedAt = t;
        break;
      }
      if (pose.x === 0 && pose.y === 0 && landedAt === -1) landedAt = t;
    }
    expect(landedAt).toBeGreaterThan(0);
    expect(endedAt).toBe(landedAt + 1);
  });

  it("moves only the axes present in by", () => {
    const start: Start = { at: 0, pose: { x: 0, y: 20 }, speed: { x: 0, y: 0 }, mode: "replace" };
    const onlyX = shift(0, start, { by: { x: -40 } }, unusedWorld);
    expect(onlyX).toEqual({ x: -40 });
    expect("y" in (onlyX ?? {})).toBe(false);
  });

  it("adds to what is left on an add lane when shifted a second time mid-travel", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const el = engine.element("a", { x: 0, y: 0 });
    el.run(shift, { by: { x: -100, y: 0 } }, { lane: "layout" });
    clock.to(100);
    const before = writer.poseAt("a", 100)?.x ?? 0;
    expect(before).toBeLessThan(0);
    expect(before).toBeGreaterThan(-100);

    el.run(shift, { by: { x: -50, y: 0 } }, { lane: "layout" });
    engine.draw();
    const after = writer.poseAt("a", 100)?.x ?? 0;
    expect(after).toBeCloseTo(before - 50, 4);

    clock.to(2000);
    expect(writer.poseAt("a", 2000)?.x).toBe(0);
  });

  it("rejects non-finite by or non-positive spring params", () => {
    const start: Start = { at: 0, pose: { x: 0 }, speed: { x: 0 }, mode: "replace" };
    expect(() => shift(0, start, { by: { x: Number.NaN } }, unusedWorld)).toThrow(RangeError);
    expect(() => shift(0, start, { by: { x: 10 }, stiffness: 0 }, unusedWorld)).toThrow(RangeError);
    expect(() => shift(0, start, { by: { x: 10 }, damping: -1 }, unusedWorld)).toThrow(RangeError);
  });
});
