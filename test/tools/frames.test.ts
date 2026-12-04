import { describe, expect, it } from "vitest";
import { median, spanCosts, tenthOf } from "../../src/tools/frames.ts";
import { parseScript } from "../../src/tools/index.ts";
import type { Frame } from "../../src/tools/page.ts";

/** Reads at the given times; scroll and middle per read; the scroll range is 1000. */
function frames(reads: readonly [number, number][]): Frame[] {
  return reads.map(([t, scrollY]) => ({
    t,
    seen: {},
    scrollY,
    scrollRange: 1000,
    middle: scrollY + 400,
  }));
}

describe("spanCosts: real frame time per span of the scroll", () => {
  it("gives median, p95 and frames over 1000/30 ms of a known list", () => {
    const gaps = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    let t = 0;
    const reads: [number, number][] = [[0, 0]];
    for (const gap of gaps) reads.push([(t += gap), 0]);
    const [first] = spanCosts(frames(reads));
    expect(first).toEqual({ span: "0-10%", frames: 10, medianMs: 55, p95Ms: 100, over33: 7 });
    expect(median([1, 2, 3])).toBe(2);
  });

  it("puts each tenth's edge in the tenth above, and 100% in the last tenth", () => {
    expect(tenthOf(0, 1000)).toBe(0);
    expect(tenthOf(99.9, 1000)).toBe(0);
    expect(tenthOf(100, 1000)).toBe(1);
    expect(tenthOf(1000, 1000)).toBe(9);
    expect(tenthOf(50, 0)).toBe(0);
    const costs = spanCosts(
      frames([
        [0, 0],
        [16, 550],
        [56, 1000],
      ]),
    );
    expect(costs.map((c) => c.span)).toHaveLength(10);
    expect(costs[5]).toMatchObject({ span: "50-60%", frames: 1, medianMs: 16 });
    expect(costs[9]).toMatchObject({ span: "90-100%", frames: 1, medianMs: 40, over33: 1 });
  });

  it("parses a script's spans and refuses a non-string entry", () => {
    const base = { follow: ["dot"], bursts: [[]] };
    expect(parseScript(JSON.stringify({ ...base, spans: ["#a"] })).spans).toEqual(["#a"]);
    expect(() => parseScript(JSON.stringify({ ...base, spans: ["#a", 3] }))).toThrow(/spans/);
  });

  it("gives each element span the frames whose viewport middle lies in its box", () => {
    const costs = spanCosts(
      frames([
        [0, 0],
        [20, 0],
        [60, 1000],
        [70, 3000],
      ]),
      [
        { span: "#top", box: { top: 0, bottom: 1000 } },
        { span: "#deep", box: { top: 1000, bottom: 2000 } },
        { span: "#gone" },
      ],
    );
    expect(costs).toEqual([
      { span: "#top", frames: 1, medianMs: 20, p95Ms: 20, over33: 0 },
      { span: "#deep", frames: 1, medianMs: 40, p95Ms: 40, over33: 1 },
      { span: "#gone", frames: 0, medianMs: 0, p95Ms: 0, over33: 0 },
    ]);
  });
});
