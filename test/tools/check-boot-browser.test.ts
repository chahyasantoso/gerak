import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { ROOT } from "./fixtures.ts";

const PAGE = "test/tools/pages/boot.html";

function script() {
  return parseScript(
    JSON.stringify({
      follow: ["box"],
      bursts: [[["#go", 500]]],
      settle: 300,
    }),
  );
}

describe("E127: startup diagnostics under check --real --diagnostics", () => {
  it("reports longTasks, transfer, lcp and nonComposited without changing clean", async () => {
    const report = await checkPage(ROOT, PAGE, script(), undefined, {
      real: true,
      diagnostics: true,
    });

    expect(report.clean).toBe(true);
    const boot = report.diagnostics?.real?.boot;
    expect(boot).toBeDefined();
    expect(boot?.longTasks.count).toBeGreaterThanOrEqual(1);
    expect(boot?.longTasks.maxMs).toBeGreaterThanOrEqual(80);
    expect(boot?.longTasks.blockingMs).toBeGreaterThanOrEqual(30);
    expect(boot?.transfer.bytes).toBeGreaterThan(0);
    expect(boot?.transfer.requests).toBeGreaterThanOrEqual(2);
    expect(boot?.transfer.largest.length).toBeGreaterThanOrEqual(1);
    expect(boot?.transfer.largest.some((entry) => entry.url.includes("boot-asset.svg"))).toBe(true);
    expect(boot?.lcp).toBeDefined();
    expect(boot?.lcp?.ms).toBeGreaterThan(0);
    expect(boot?.lcp?.element).toContain("h1#hero");
    expect(boot?.nonComposited).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          element: expect.stringContaining("pulse"),
          property: "visibility",
          animation: "blink",
        }),
      ]),
    );
  }, 60_000);

  it("omits real boot diagnostics when real is not set", async () => {
    const report = await checkPage(ROOT, PAGE, script(), undefined, { diagnostics: true });
    expect(report.diagnostics?.real).toBeUndefined();
  }, 60_000);

  it("omits diagnostics when diagnostics is not set", async () => {
    const report = await checkPage(ROOT, PAGE, script(), undefined, { real: true });
    expect(report.diagnostics).toBeUndefined();
  }, 60_000);
});
