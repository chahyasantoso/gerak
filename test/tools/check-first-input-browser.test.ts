import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { ROOT } from "./fixtures.ts";

const PAGE = "test/tools/pages/first-input.html";
const DIAGNOSED = { real: true, diagnostics: true };

function script(bursts: readonly unknown[]) {
  return parseScript(JSON.stringify({ follow: ["box"], bursts, settle: 400 }));
}

describe("E132: what the first input sets off, under check --real --diagnostics", () => {
  it("reports the press's long task and load there, and not in boot, without changing clean", async () => {
    const report = await checkPage(ROOT, PAGE, script([[["#go", 0]]]), undefined, DIAGNOSED);
    const real = report.diagnostics?.real;

    expect(report.clean).toBe(true);
    expect(real?.firstInput?.quiet).toBe(true);
    expect(real?.firstInput?.longTasks.count).toBeGreaterThanOrEqual(1);
    expect(real?.firstInput?.longTasks.maxMs).toBeGreaterThanOrEqual(190);
    expect(real?.firstInput?.longTasks.blockingMs).toBeGreaterThanOrEqual(140);
    expect(real?.firstInput?.transfer.requests).toBe(1);
    expect(real?.firstInput?.transfer.bytes).toBeGreaterThan(0);
    expect(real?.firstInput?.transfer.largest[0]?.url).toContain("boot-asset.svg?pressed");

    expect(real?.boot?.longTasks.maxMs).toBeLessThan(190);
    expect(real?.boot?.transfer.largest.some(({ url }) => url.includes("pressed"))).toBe(false);
  }, 60_000);

  it("waits for the first burst that has an input", async () => {
    const bursts = [[{ probe: "before" }], [["#go", 0]]];
    const report = await checkPage(ROOT, PAGE, script(bursts), undefined, DIAGNOSED);
    expect(report.diagnostics?.real?.firstInput?.longTasks.maxMs).toBeGreaterThanOrEqual(190);
  }, 60_000);

  it("says when the page never went quiet", async () => {
    const report = await checkPage(
      ROOT,
      `${PAGE}?busy`,
      script([[["#go", 0]]]),
      undefined,
      DIAGNOSED,
    );
    expect(report.clean).toBe(true);
    expect(report.diagnostics?.real?.firstInput?.quiet).toBe(false);
  }, 60_000);

  it("keeps the session, without the field, when the page goes elsewhere during the wait", async () => {
    const report = await checkPage(
      ROOT,
      `${PAGE}?leave`,
      script([[["#go", 0]]]),
      undefined,
      DIAGNOSED,
    );
    expect(report.realErrors).toEqual([]);
    expect(report.diagnostics?.real?.idleFrames).toBeDefined();
    expect(report.diagnostics?.real?.firstInput).toBeUndefined();
  }, 60_000);

  it("counts idle frames in the settle, not in the wait that follows it", async () => {
    const report = await checkPage(
      ROOT,
      `${PAGE}?busy&spin`,
      script([[["#go", 0]]]),
      undefined,
      DIAGNOSED,
    );
    expect(report.diagnostics?.real?.firstInput?.quiet).toBe(false);
    expect(report.diagnostics?.real?.idleFrames).toBeGreaterThan(0);
  }, 60_000);

  it("leaves it out with no input in the script", async () => {
    const bursts = [[{ probe: "still" }]];
    const report = await checkPage(ROOT, PAGE, script(bursts), undefined, DIAGNOSED);
    expect(report.diagnostics?.real?.boot).toBeDefined();
    expect(report.diagnostics?.real?.firstInput).toBeUndefined();
  }, 60_000);
});
