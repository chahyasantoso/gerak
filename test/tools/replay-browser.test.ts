import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, SCRIPT } from "./fixtures.ts";
import { parseScript, replayPage } from "../../src/tools/index.ts";

describe("gerak replay: the clicks played on virtual time at 60 and 30 fps", () => {
  it("finds a gerak page the same at every shared frame", async () => {
    const report = await replayPage(ROOT, "test/tools/pages/smooth.html", SCRIPT);

    expect(report.frames).toBeGreaterThan(100);
    expect(report.differences).toEqual([]);
    expect(report.same).toBe(true);
  });

  it("lets a loading screen play to its end, and starts at 0 after it", async () => {
    const script = parseScript('{ "follow": ["cover", "card"], "bursts": [[["#go", 50]]] }');
    const report = await replayPage(ROOT, "test/tools/pages/loading.html", script);

    expect(report.differences).toEqual([]);
    expect(report.same).toBe(true);
  });

  it("finds a page that draws a random number different", async () => {
    const report = await replayPage(ROOT, "test/tools/pages/jumpy.html", SCRIPT);

    expect(report.same).toBe(false);
  });

  it("reports deferred page errors raised during batched replay", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-replay-err-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body style="margin:0"><div data-box="a" style="width:20px;height:20px"></div><script>const draw = (t) => { if (t >= 50) throw new Error("boom in replay"); requestAnimationFrame(draw); }; requestAnimationFrame(draw);</script></body></html>`,
      );
      const script = parseScript(
        JSON.stringify({ track: "[data-box]", name: "data-box", bursts: [[]], settle: 120 }),
      );
      const report = await replayPage(dir, "index.html", script);

      expect(report.same).toBe(false);
      expect(report.differences.some((d) => d.includes("boom in replay"))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
