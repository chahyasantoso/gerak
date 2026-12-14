import { describe, expect, it } from "vitest";
import type { Move, Start, World } from "../../src/core/index.ts";
import { stepped } from "../../src/moves/index.ts";
import { gridIndex, gridOf } from "../../src/moves/stepped.ts";

const NO_WORLD: World = {
  poseOf: () => {
    throw new Error("stepped reads no other element");
  },
};

const linearX: Move<{ readonly rate: number; readonly end?: number }> = (t, start, params) => {
  if (params.end !== undefined && t > params.end) return null;
  return { x: (start.pose.x ?? 0) + t * params.rate };
};

describe("E76: stepped", () => {
  it("evaluates the inner move at the grid time at or below start.at + t", () => {
    const move = stepped(linearX, { fps: 8 });
    const start: Start = { at: 50, pose: { x: 10 }, speed: {}, mode: "replace" };
    // At 8 fps, grid ticks are 0, 125, 250, 375, ...
    // start.at + t = 50 + 100 = 150 -> grid time 125 -> inner t = 75
    expect(move(100, start, { rate: 2 }, NO_WORLD)).toEqual({ x: 10 + 75 * 2 });
    // start.at + t = 50 + 50 = 100 -> grid time 0 -> inner t = max(0, -50) = 0
    expect(move(50, start, { rate: 2 }, NO_WORLD)).toEqual({ x: 10 });
    // returns null when inner move returns null
    expect(move(300, start, { rate: 1, end: 150 }, NO_WORLD)).toBeNull();
  });

  it("steps two runs with different start.at on the same global ticks", () => {
    const move = stepped(linearX, { fps: 8 });
    const a: Start = { at: 0, pose: { x: 0 }, speed: {}, mode: "replace" };
    const b: Start = { at: 40, pose: { x: 0 }, speed: {}, mode: "replace" };
    const changedA: number[] = [];
    const changedB: number[] = [];
    let prevA: number | undefined;
    let prevB: number | undefined;

    for (let tick = 0; tick <= 60; tick++) {
      const time = (tick * 1000) / 60;
      if (time >= 40) {
        const va = move(time - a.at, a, { rate: 1 }, NO_WORLD)?.x;
        const vb = move(time - b.at, b, { rate: 1 }, NO_WORLD)?.x;
        if (prevA !== undefined && va !== prevA) changedA.push(tick);
        if (prevB !== undefined && vb !== prevB) changedB.push(tick);
        prevA = va;
        prevB = vb;
      }
    }
    expect(changedA.length).toBeGreaterThan(0);
    expect(changedA).toEqual(changedB);
    expect(gridIndex(125, 8)).toBe(1);
    expect(gridIndex(124.9, 8)).toBe(0);
  });

  it("reports fps from gridOf for a stepped move and undefined for a plain move", () => {
    const move = stepped(linearX, { fps: 12 });
    expect(gridOf(move)).toBe(12);
    expect(gridOf(linearX)).toBeUndefined();
    expect(gridOf(null)).toBeUndefined();
    expect(gridOf({})).toBeUndefined();
  });

  it("throws RangeError starting with stepped: for invalid fps", () => {
    expect(() => stepped(linearX, { fps: 0 })).toThrow(RangeError);
    expect(() => stepped(linearX, { fps: 0 })).toThrow(/^stepped:/);
    expect(() => stepped(linearX, { fps: -8 })).toThrow(/^stepped:/);
    expect(() => stepped(linearX, { fps: Number.NaN })).toThrow(/^stepped:/);
    expect(() => stepped(linearX, { fps: Number.POSITIVE_INFINITY })).toThrow(/^stepped:/);
  });
});
