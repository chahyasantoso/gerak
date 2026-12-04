import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { ROOT } from "./fixtures.ts";

const PAGE = "test/tools/pages/frames.html";

function script(spans?: readonly string[]) {
  return parseScript(
    JSON.stringify({
      follow: ["dot"],
      bursts: [[{ scroll: 1, ms: 4000 }]],
      settle: 300,
      ...(spans === undefined ? {} : { spans }),
    }),
  );
}

describe("E70: frame cost per span of the scroll on the real clock", () => {
  it("reports the slow tenth above 33 ms and the others below, without changing clean", async () => {
    const [diagnosed, plain] = await Promise.all([
      checkPage(ROOT, PAGE, script(), undefined, { real: true, diagnostics: true }),
      checkPage(ROOT, PAGE, script(), undefined, { real: true }),
    ]);

    const spans = diagnosed.diagnostics?.real?.spans ?? [];
    expect(spans.map((s) => s.span)).toEqual([
      "0-10%",
      "10-20%",
      "20-30%",
      "30-40%",
      "40-50%",
      "50-60%",
      "60-70%",
      "70-80%",
      "80-90%",
      "90-100%",
    ]);
    for (const span of spans) {
      expect(span.frames).toBeGreaterThan(0);
      if (span.span === "50-60%") expect(span.medianMs).toBeGreaterThan(1000 / 30);
      else expect(span.medianMs).toBeLessThan(1000 / 30);
    }
    expect(plain.diagnostics).toBeUndefined();
    expect(diagnosed.clean).toBe(plain.clean);
    expect(diagnosed.findings).toEqual(plain.findings);
  }, 60_000);

  it("gives each `spans` element its own span", async () => {
    const report = await checkPage(ROOT, PAGE, script(["#band", "#first"]), undefined, {
      real: true,
      diagnostics: true,
    });

    const spans = report.diagnostics?.real?.spans ?? [];
    expect(spans.map((s) => s.span)).toEqual(["#band", "#first"]);
    expect(spans[0]?.medianMs).toBeGreaterThan(1000 / 30);
    expect(spans[1]?.medianMs).toBeLessThan(1000 / 30);
  }, 60_000);
});
