import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { ROOT } from "./fixtures.ts";

function followed(name: string) {
  return parseScript(JSON.stringify({ follow: [name], bursts: [[]], settle: 800 }));
}

const page = (which: string) => `test/tools/pages/overlap.html?case=${which}`;

describe("E61: a followed node held over text", () => {
  it("gives one heldOverText finding for a node resting on a paragraph", async () => {
    const report = await checkPage(ROOT, page("held"), followed("mover"));

    expect(report.errors).toEqual([]);
    expect(report.findings).toHaveLength(1);
    const [finding] = report.findings;
    expect(finding?.kind).toBe("heldOverText");
    expect(finding?.node).toMatch(/^mover#/);
    expect(finding?.detail).toContain('held over p#para "Corals grow slowly in wa');
    expect(report.clean).toBe(false);
  });

  it("gives no finding for a node crossing the paragraph within one read", async () => {
    const report = await checkPage(ROOT, page("pass"), followed("mover"));

    expect(report.errors).toEqual([]);
    expect(report.findings).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("gives none for an icon moving inside its own line of text", async () => {
    const report = await checkPage(ROOT, page("inline"), followed("icon"));

    expect(report.errors).toEqual([]);
    expect(report.findings).toEqual([]);
    expect(report.info.filter((f) => f.kind === "heldOverText")).toEqual([]);
  });

  for (const which of ["allowNode", "allowText", "behind", "behindQuiet"]) {
    it(`gives none when held but ${which}`, async () => {
      const report = await checkPage(ROOT, page(which), followed("mover"));

      expect(report.errors).toEqual([]);
      expect(report.findings).toEqual([]);
      expect(report.info.filter((f) => f.kind === "heldOverText")).toEqual([]);
      expect(report.clean).toBe(true);
    });
  }

  it("E89: gives none for a node held over screen-reader-only text", async () => {
    const report = await checkPage(ROOT, page("srOnly"), followed("mover"));

    expect(report.errors).toEqual([]);
    expect(report.findings).toEqual([]);
    expect(report.info.filter((f) => f.kind === "heldOverText")).toEqual([]);
  });

  it("E89: names the visible letters of split text and not its hidden copy", async () => {
    const report = await checkPage(ROOT, page("split"), followed("mover"));

    expect(report.errors).toEqual([]);
    expect(report.findings.length).toBeGreaterThan(0);
    for (const finding of report.findings) {
      expect(finding.kind).toBe("heldOverText");
      expect(finding.detail).not.toContain("Corals grow");
    }
  });

  it("gives one finding for a canvas particle held over a heading", async () => {
    const report = await checkPage(ROOT, page("canvas"), followed("fish"));

    expect(report.errors).toEqual([]);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.node).toMatch(/^fish#/);
    expect(report.findings[0]?.detail).toContain('h2#title "Reef life above the cor');
  });
});
