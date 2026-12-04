import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { isRecord, ROOT, SCRIPT } from "./fixtures.ts";

const OVERLAPPING_ONLY = {
  track: "[data-box]",
  name: "data-box",
  bursts: [[["#add", 0], { probe: "end" }]],
  settle: 400,
};

describe("E58: check decides clean on virtual passes and reports how it ran", () => {
  it("plays only the overlapping pass when no click, hover or scroll waits", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/smooth.html",
      parseScript(JSON.stringify(OVERLAPPING_ONLY)),
    );

    expect(report.passes).toEqual(["overlapping"]);
    expect(report.clean).toBe(true);
    expect(report.renderer.length).toBeGreaterThan(0);
    expect(report.followed).toEqual({ elements: 1, nodes: 0, moved: 1 });
    expect(report.probes?.end).toBeDefined();
    expect("diagnostics" in report).toBe(false);
  });

  it("plays slow and overlapping when a click waits, and compares where they settle", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/smooth.html", SCRIPT);

    expect(report.passes).toEqual(["slow", "overlapping"]);
    expect(report.settledOff).toEqual([]);
    expect(report.findings).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("finds a deliberate jump on virtual time, with its node, box, time and scroll", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/jumpy.html", SCRIPT);

    expect(report.clean).toBe(false);
    const [worst] = report.jumps;
    expect(worst).toBeDefined();
    if (worst === undefined) return;
    expect(worst.kind).toBe("jump");
    expect(["slow", "overlapping"]).toContain(worst.pass);
    expect(worst.node.length).toBeGreaterThan(0);
    expect(worst.box.width).toBeGreaterThan(0);
    expect(worst.at).toBeGreaterThan(0);
    expect(worst.scrollY).toBe(0);
  });

  it("gives diagnostics only under --diagnostics", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-check-runs-"));
    const scriptPath = join(dir, "clicks.json");
    try {
      await writeFile(scriptPath, JSON.stringify(OVERLAPPING_ONLY));
      const run = (extra: readonly string[]) =>
        spawnSync(
          process.execPath,
          [
            join(ROOT, "dist/tools/bin.js"),
            "check",
            ROOT,
            "test/tools/pages/smooth.html",
            scriptPath,
            ...extra,
          ],
          { cwd: ROOT, encoding: "utf8", timeout: 120_000 },
        );
      const plain = run([]);
      expect(plain.status, plain.stderr).toBe(0);
      const plainData: unknown = JSON.parse(plain.stdout);
      expect(isRecord(plainData) && "diagnostics" in plainData).toBe(false);

      const diagnosed = run(["--diagnostics"]);
      expect(diagnosed.status, diagnosed.stderr).toBe(0);
      const data: unknown = JSON.parse(diagnosed.stdout);
      expect(data).toMatchObject({
        clean: true,
        passes: ["overlapping"],
        diagnostics: { overlapping: { frames: expect.any(Number) } },
      });
      const frames =
        isRecord(data) && isRecord(data.diagnostics) && isRecord(data.diagnostics.overlapping)
          ? data.diagnostics.overlapping.frames
          : undefined;
      expect(frames).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
