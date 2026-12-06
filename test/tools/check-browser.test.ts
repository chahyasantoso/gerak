import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { ROOT, SCRIPT } from "./fixtures.ts";

describe("gerak check: the clicks played slow and overlapping", () => {
  it("finds a page whose motion turns from where it is clean", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/smooth.html", SCRIPT);

    expect(report.passes).toEqual(["slow", "overlapping"]);
    expect(report.followed.elements).toBeGreaterThan(0);
    expect(report.jumps).toEqual([]);
    expect(report.settledOff).toEqual([]);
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

    expect(report.followed).toEqual({ elements: 0, nodes: 0, moved: 0 });
    expect(report.errors).toEqual([
      "nothing followed: track selector `[data-none]` matched no node in any frame",
    ]);
    expect(report.clean).toBe(false);
  });

  it("finds the jumps on a page that sets places at once", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/jumpy.html", SCRIPT);

    expect(report.jumps.length).toBeGreaterThan(0);
    expect(report.clean).toBe(false);
  });

  it("E78: reports only the uncut element when a cut and an uncut element jump in the same frame", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-box]",
        name: "data-box",
        bursts: [[["#go", 50]]],
        settle: 200,
      }),
    );
    const report = await checkPage(ROOT, "test/tools/pages/cut.html", script);

    expect(report.clean).toBe(false);
    expect(report.jumps.some((jump) => jump.node === "uncut")).toBe(true);
    expect(report.jumps.some((jump) => jump.node === "cut")).toBe(false);
  });

  it("E86: reports clean with no jump or missing-node error for a timed removal across a loop seam", async () => {
    const script = parseScript(
      JSON.stringify({
        follow: ["a", "b", "c"],
        bursts: [[{ probe: "mid", after: 1500 }]],
        settle: 1000,
      }),
    );
    const report = await checkPage(ROOT, "test/tools/pages/remove-at.html", script);

    expect(report.clean).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.jumps).toEqual([]);
    expect(report.followed.nodes).toBe(3);
    expect(report.followed.moved).toBeGreaterThan(0);
  });
});
