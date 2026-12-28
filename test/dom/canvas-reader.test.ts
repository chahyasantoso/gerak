import { describe, expect, it } from "vitest";
import { createNodeTracker, finiteOr } from "../../src/core/writer-state.ts";
import { particleName, turnedSize } from "../../src/dom/canvas.ts";

describe("E57: the canvas reader's pure parts", () => {
  it("names a particle by its own string `name` field only", () => {
    expect(particleName({ name: "dot" })).toBe("dot");
    expect(particleName({ name: 3 })).toBe("");
    expect(particleName({})).toBe("");
  });

  it("gives the axis-aligned size of a turned box", () => {
    expect(turnedSize(20, 10, 0)).toEqual({ width: 20, height: 10 });
    const quarter = turnedSize(20, 10, 90);
    expect(quarter.width).toBeCloseTo(10, 9);
    expect(quarter.height).toBeCloseTo(20, 9);
  });
});

describe("E131: shared writer state helpers", () => {
  it("finiteOr returns finite numbers and falls back otherwise", () => {
    expect(finiteOr(0, 7)).toBe(0);
    expect(finiteOr(-3.5, 7)).toBe(-3.5);
    expect(finiteOr(undefined, 7)).toBe(7);
    expect(finiteOr(Number.NaN, 7)).toBe(7);
    expect(finiteOr(Number.POSITIVE_INFINITY, 7)).toBe(7);
    expect(finiteOr(Number.NEGATIVE_INFINITY, 7)).toBe(7);
  });

  it("createNodeTracker assigns 0-based labels, counts cuts, tracks kept places, and clears", () => {
    const tracker = createNodeTracker<object, number>();
    const a = { name: "a" };
    const b = { name: "b" };

    expect(tracker.labelOf(a)).toBeUndefined();
    expect(tracker.label(a)).toBe(0);
    expect(tracker.label(b)).toBe(1);
    expect(tracker.label(a)).toBe(0);
    expect(tracker.labelOf(b)).toBe(1);

    expect(tracker.cuts(a)).toBe(0);
    tracker.cut(a);
    tracker.cut(a);
    expect(tracker.cuts(a)).toBe(2);
    expect(tracker.cuts(b)).toBe(0);

    expect(tracker.hasKept(a)).toBe(false);
    expect(tracker.keep(a, 0)).toBe(true);
    expect(tracker.keep(a, 9)).toBe(false);
    expect(tracker.hasKept(a)).toBe(true);
    expect([...tracker.kept()]).toEqual([[a, 0]]);
    expect(tracker.take(a)).toBe(0);
    expect(tracker.hasKept(a)).toBe(false);
    expect(tracker.take(a)).toBeUndefined();

    tracker.keep(b, 1);
    tracker.forget(a);
    expect(tracker.labelOf(a)).toBeUndefined();
    expect(tracker.label(a)).toBe(2);
    tracker.clear();
    expect(tracker.labelOf(a)).toBeUndefined();
    expect(tracker.cuts(a)).toBe(0);
    expect(tracker.hasKept(b)).toBe(false);
    expect([...tracker.kept()]).toEqual([]);
    expect(tracker.label(b)).toBe(0);
  });
});
