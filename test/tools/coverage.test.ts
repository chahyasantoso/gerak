import { describe, expect, it } from "vitest";
import { movedIn } from "../../src/tools/coverage.ts";
import { scrollTravel, type Frame } from "../../src/tools/page.ts";

function frame(scrollY: number, seen: Record<string, readonly [number, number]>): Frame {
  const places: Frame["seen"] = {};
  for (const [key, [x, y]] of Object.entries(seen)) places[key] = { x, y, leaving: false };
  return { t: 0, seen: places, scrollY };
}

describe("movedIn: a followed node moved in the viewport and on the page", () => {
  it("does not count a still fixed node while the page scrolls", () => {
    expect(movedIn([frame(0, { a: [10, 40] }), frame(100, { a: [10, 40] })]).size).toBe(0);
  });

  it("does not count a still in-flow node scrolled with the page", () => {
    expect(movedIn([frame(0, { a: [10, 400] }), frame(100, { a: [10, 300] })]).size).toBe(0);
  });

  it("counts a real move, in x or against the scroll", () => {
    expect([...movedIn([frame(0, { a: [10, 40] }), frame(0, { a: [12, 40] })])]).toEqual(["a"]);
    expect([...movedIn([frame(0, { b: [10, 40] }), frame(100, { b: [10, 90] })])]).toEqual(["b"]);
  });

  it("ignores moves of 1 px or less and a node not shown in both reads", () => {
    expect(movedIn([frame(0, { a: [10, 40] }), frame(0, { a: [11, 41] })]).size).toBe(0);
    expect(movedIn([frame(0, {}), frame(0, { a: [500, 500] }), frame(0, {})]).size).toBe(0);
  });

  it("E79: scrollTravel sums vertical and horizontal scroll distance between frames", () => {
    const a: Frame = { t: 0, seen: {}, scrollY: 10, scrollX: 20 };
    const b: Frame = { t: 16, seen: {}, scrollY: 40, scrollX: 5 };
    expect(scrollTravel(a, b)).toBe(45);
    expect(scrollTravel({ t: 0, seen: {} }, { t: 16, seen: {}, scrollX: 30 })).toBe(30);
  });
});
