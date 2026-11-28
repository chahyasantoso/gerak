import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkPage, parseScript, renderPage, replayPage } from "../../src/tools/index.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT = parseScript(
  JSON.stringify({
    track: "[data-box]",
    name: "data-box",
    bursts: [
      [
        ["#add", 0],
        ["#add", 80],
        ["#add", 80],
      ],
      [
        ["#shift", 0],
        ["#add", 60],
      ],
    ],
    settle: 900,
  }),
);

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

describe("gerak replay: the clicks played on virtual time at 60 and 30 fps", () => {
  it("finds a gerak page the same at every shared frame", async () => {
    const report = await replayPage(ROOT, "test/tools/pages/smooth.html", SCRIPT);

    expect(report.frames).toBeGreaterThan(100);
    expect(report.differences).toEqual([]);
    expect(report.same).toBe(true);
  });

  it("finds a page that draws a random number different", async () => {
    const report = await replayPage(ROOT, "test/tools/pages/jumpy.html", SCRIPT);

    expect(report.same).toBe(false);
  });
});

describe("gerak render: a page drawn on virtual time", () => {
  it("writes one PNG per frame, the same bytes on every render", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-"));
    try {
      const options = { ms: 300, fps: 30, width: 320, height: 80 };
      const first = await renderPage(ROOT, "test/tools/pages/reel.html", {
        ...options,
        out: join(out, "a"),
      });
      await renderPage(ROOT, "test/tools/pages/reel.html", { ...options, out: join(out, "b") });
      const names = (await readdir(join(out, "a"))).sort();

      expect(first).toBe(10);
      expect(names).toHaveLength(10);
      for (const name of names)
        expect(await readFile(join(out, "b", name))).toEqual(await readFile(join(out, "a", name)));
      const start = await readFile(join(out, "a", names[0] ?? ""));
      const end = await readFile(join(out, "a", names.at(-1) ?? ""));
      expect(start.equals(end)).toBe(false);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });
});
