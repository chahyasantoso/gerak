import { describe, expect, it } from "vitest";
import { stagger } from "../../src/moves/index.ts";

describe("E30: stagger", () => {
  it("computes offsets from start (default), end, center and numeric index", () => {
    expect([0, 1, 2, 3, 4].map((i) => stagger(i, 5, { each: 50 }))).toEqual([0, 50, 100, 150, 200]);
    expect([0, 1, 2, 3, 4].map((i) => stagger(i, 5, { each: 50, from: "start" }))).toEqual([
      0, 50, 100, 150, 200,
    ]);
    expect([0, 1, 2, 3, 4].map((i) => stagger(i, 5, { each: 50, from: "end" }))).toEqual([
      200, 150, 100, 50, 0,
    ]);
    expect([0, 1, 2, 3, 4].map((i) => stagger(i, 5, { each: 50, from: "center" }))).toEqual([
      100, 50, 0, 50, 100,
    ]);
    expect([0, 1, 2, 3, 4].map((i) => stagger(i, 5, { each: 50, from: 1 }))).toEqual([
      50, 0, 50, 100, 150,
    ]);
  });

  it("puts both middle items at 0 for an even center and steps by whole items", () => {
    expect([0, 1, 2, 3].map((i) => stagger(i, 4, { each: 40, from: "center" }))).toEqual([
      40, 0, 0, 40,
    ]);
    expect([0, 1, 2, 3, 4, 5].map((i) => stagger(i, 6, { each: 30, from: "center" }))).toEqual([
      60, 30, 0, 0, 30, 60,
    ]);
    expect(stagger(0, 1, { each: 40, from: "center" })).toBe(0);
    expect([0, 1].map((i) => stagger(i, 2, { each: 40, from: "center" }))).toEqual([0, 0]);
  });

  it("allows each = 0 and fractional numeric from", () => {
    expect(stagger(2, 5, { each: 0, from: "end" })).toBe(0);
    expect(stagger(0, 4, { each: 20, from: 1.5 })).toBe(30);
  });

  it("throws RangeError on invalid count, i, each, or from", () => {
    expect(() => stagger(0, 0, { each: 10 })).toThrow(RangeError);
    expect(() => stagger(0, -1, { each: 10 })).toThrow(RangeError);
    expect(() => stagger(0, 2.5, { each: 10 })).toThrow(RangeError);
    expect(() => stagger(0, Number.NaN, { each: 10 })).toThrow(RangeError);
    expect(() => stagger(-1, 3, { each: 10 })).toThrow(RangeError);
    expect(() => stagger(3, 3, { each: 10 })).toThrow(RangeError);
    expect(() => stagger(1.5, 3, { each: 10 })).toThrow(RangeError);
    expect(() => stagger(0, 3, { each: -1 })).toThrow(RangeError);
    expect(() => stagger(0, 3, { each: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => stagger(0, 3, { each: Number.NaN })).toThrow(RangeError);
    expect(() => stagger(0, 3, { each: 10, from: Number.NaN })).toThrow(RangeError);
    expect(() => stagger(0, 3, { each: 10, from: Number.POSITIVE_INFINITY })).toThrow(RangeError);
  });
});
