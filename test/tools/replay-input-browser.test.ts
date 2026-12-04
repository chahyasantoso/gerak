import { describe, expect, it } from "vitest";
import { ROOT } from "./fixtures.ts";
import { parseScript, replayPage } from "../../src/tools/index.ts";

const scrollScript = (near?: number) =>
  parseScript(
    JSON.stringify({
      track: "[data-item]",
      name: "data-item",
      bursts: [
        [
          { scroll: 1, ms: 400 },
          { scroll: 0, after: 50, ms: 400 },
        ],
      ],
      settle: 200,
      ...(near === undefined ? {} : { near }),
    }),
  );

describe("E62: replay tolerates frame-rate differences that live input causes", () => {
  it("is the same at 60 and 30 fps for a node following a smoothed scroll value", async () => {
    const report = await replayPage(ROOT, "test/tools/pages/smooth-scroll.html", scrollScript());

    expect(report.frames).toBeGreaterThan(50);
    expect(report.differences).toEqual([]);
    expect(report.same).toBe(true);
  });

  it("reports the smoothed scroll node when its 30 fps difference exceeds near", async () => {
    const report = await replayPage(ROOT, "test/tools/pages/smooth-scroll.html", scrollScript(0.1));

    expect(report.same).toBe(false);
    expect(report.differences.some((d) => d.includes("at 30 fps"))).toBe(true);
  });

  it("reports a time-driven node that moves 1 px per frame callback at 30 fps", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [[["#go", 200]]],
        settle: 200,
      }),
    );
    const report = await replayPage(ROOT, "test/tools/pages/frame-step.html", script);

    expect(report.same).toBe(false);
    expect(report.differences.some((d) => d.includes("at 30 fps"))).toBe(true);
  });
});
