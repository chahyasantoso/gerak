import { describe, expect, it } from "vitest";
import { frameLines, reportFrames, type FrameGap } from "../../src/dom/frame-report.ts";

/** Frames of `part` one after the other from `from`, each `gaps` ms after the last. */
function run(part: string, from: number, gaps: readonly number[]): FrameGap[] {
  let at = from;
  return gaps.map((gap) => ({ part, at: (at += gap), gap, script: 2 }));
}

const steady = (n: number, gap: number): number[] => Array.from({ length: n }, () => gap);

describe("the report of a page's frames", () => {
  const gaps = [
    ...run("menu", 0, steady(30, 8.3)),
    ...run("pile", 1000, [...steady(16, 8.3), 25, 4, 60, ...steady(1, 8.3)]),
  ];

  it("measures late frames against the screen's own rate, for each part in the order seen", () => {
    const report = reportFrames(gaps);
    expect(report.usual).toBe(8.3);
    expect(report.parts).toEqual([
      { part: "menu", frames: 30, late: 0, median: 8.3, worst: 8.3, script: 2 },
      { part: "pile", frames: 20, late: 0.1, median: 8.3, worst: 60, script: 2 },
    ]);
  });

  it("lists the slowest first, with the script that was running where the browser said", () => {
    const [worst, second, ...rest] = reportFrames(gaps, [
      { from: 1170, to: 1220, cause: "decode app.js" },
    ]).slowest;
    expect(worst).toMatchObject({ part: "pile", gap: 60, cause: "decode app.js" });
    expect(second).toMatchObject({ gap: 25 });
    expect(second).not.toHaveProperty("cause");
    expect(rest).toEqual([]);
  });

  it("reads as a few lines of text", () => {
    expect(
      frameLines(reportFrames(gaps, [{ from: 1170, to: 1220, cause: "decode app.js" }])),
    ).toEqual([
      "Screen: 120 frames a second (8.3 ms)",
      "menu  0% of 30 late, worst 8.3 ms, script 2.0 ms",
      "pile  10% of 20 late, worst 60.0 ms, script 2.0 ms",
      "slow: 60.0 ms in pile, script 2.0 ms, decode app.js",
      "slow: 25.0 ms in pile, script 2.0 ms",
    ]);
    expect(frameLines(reportFrames([]))).toEqual(["No frame seen yet: move something"]);
  });
});
