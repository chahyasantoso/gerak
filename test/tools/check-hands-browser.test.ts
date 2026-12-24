import { describe, expect, it } from "vitest";
import {
  checkPage,
  parseScript,
  replayPage,
  serve,
  type CheckReport,
} from "../../src/tools/index.ts";
import { launch, realSession } from "../../src/tools/page.ts";
import { ROOT } from "./fixtures.ts";

const PAGE = "test/tools/pages/hands.html";
const track = { track: ".thing", name: "id" };

const check = (
  bursts: readonly unknown[],
  options?: Parameters<typeof checkPage>[4],
  path = PAGE,
): Promise<CheckReport> =>
  checkPage(
    ROOT,
    path,
    parseScript(JSON.stringify({ ...track, bursts, settle: 1200 })),
    undefined,
    options,
  );

const xAt = (report: CheckReport, probe: string, name: string): number =>
  report.probes?.[probe]?.[name]?.x ?? Number.NaN;

describe("E122: a drag step moves the page as a person's pointer would", () => {
  it.each(["mouse", "touch"])("carries, throws and snaps with a %s", async (pointer) => {
    const report = await check([
      [
        { probe: "before" },
        { drag: "#card", by: [150, 0], ms: 300, hold: 300, rest: 200, pointer },
      ],
      [{ drag: "#strip", by: [90, 0], ms: 120, pointer }],
      [{ probe: "after" }],
    ]);
    expect(report.errors).toEqual([]);
    expect(report.jumps).toEqual([]);
    expect(xAt(report, "after", "card")).toBe(xAt(report, "before", "card"));
    // 87 px at 750 px a second glides on to 331, and the stop nearest to that is 400.
    expect(xAt(report, "after", "strip")).toBe(xAt(report, "before", "strip") + 400);
  });

  it("shows the element under the pointer while it rests, and lets go of a slow drag at the nearest stop", async () => {
    const report = await check([
      [
        { probe: "before" },
        { drag: "#strip", by: [90, 0], ms: 300, rest: 300 },
        { probe: "let go" },
      ],
      [{ probe: "after" }],
    ]);
    expect(xAt(report, "let go", "strip") - xAt(report, "before", "strip")).toBeCloseTo(87, 0);
    expect(xAt(report, "after", "strip")).toBe(xAt(report, "before", "strip"));
  });

  it("throws as far at every frame rate, off the frames too", async () => {
    const script = parseScript(
      JSON.stringify({
        ...track,
        bursts: [[{ drag: "#card", by: [150, 0], ms: 110, after: 5 }]],
        settle: 600,
      }),
    );
    expect(await replayPage(ROOT, PAGE, script)).toMatchObject({ same: true, differences: [] });
  });

  it("presses a key", async () => {
    const report = await check([
      [{ probe: "before" }, { key: "ArrowRight" }],
      [{ probe: "after" }],
    ]);
    expect(xAt(report, "after", "strip")).toBe(xAt(report, "before", "strip") + 400);
  });
});

describe("E116: a page opened for a visitor who asked for reduced motion", () => {
  const bursts = [[["#go", 100], { drag: "#strip", by: [200, 0], ms: 300 }]];

  it("is clean when everything goes through the engine", async () => {
    const report = await check(bursts, { reduced: true });
    expect(report.findings).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("names what the engine does not move", async () => {
    const report = await check([[["#go", 100]]], { reduced: true }, `${PAGE}?loner`);
    expect(report.findings.map(({ kind, node }) => [kind, node])).toContainEqual([
      "travels",
      "loner",
    ]);
    expect(report.findings.every(({ node }) => node === "loner")).toBe(true);
    expect(report.clean).toBe(false);
  });

  it("does not look for it when it is not asked to", async () => {
    const report = await check([[["#go", 100]]], {}, `${PAGE}?loner`);
    expect(report.findings.filter(({ kind }) => kind === "travels")).toEqual([]);
  });
});

describe("a real session that stops half way", () => {
  it("keeps the frames from before and names the burst", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const bursts = [[["#go", 0]], [["#gone", 0]]];
      const script = parseScript(JSON.stringify({ ...track, bursts, settle: 300, stall: 800 }));
      const session = await realSession(browser, new URL(PAGE, served.url).href, script, false);
      expect(session.frames.length).toBeGreaterThan(20);
      expect(session.settled).toHaveLength(1);
      expect(session.errors).toEqual([expect.stringContaining("the session stopped in burst 1")]);
    } finally {
      await browser.close();
      await served.close();
    }
  });
});
