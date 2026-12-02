import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { ROOT, SCRIPT } from "./fixtures.ts";

describe("gerak check: the clicks played slow and overlapping", () => {
  it("finds a page whose motion turns from where it is clean", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/smooth.html", SCRIPT);

    expect(report.slow.frames).toBeGreaterThan(30);
    expect(report.overlapping.worst).toEqual([]);
    expect(report.overlapping.settledOff).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("is not clean when it follows nothing", async () => {
    const nothing = parseScript(
      JSON.stringify({
        track: "[data-none]",
        name: "data-none",
        bursts: [[["#add", 0]]],
        settle: 200,
      }),
    );
    const report = await checkPage(ROOT, "test/tools/pages/smooth.html", nothing);

    expect(report.slow.followed).toBe(0);
    expect(report.clean).toBe(false);
  });

  it("finds the jumps on a page that sets places at once", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/jumpy.html", SCRIPT);

    expect(report.overlapping.jumpsStaying).toBeGreaterThan(0);
    expect(report.clean).toBe(false);
  });
});
