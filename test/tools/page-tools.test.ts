import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkPage,
  parseScript,
  renderPage,
  replayPage,
  type RenderReport,
} from "../../src/tools/index.ts";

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseRenderReport(raw: string): RenderReport {
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data)) throw new TypeError("render report must be an object");
  if (
    typeof data.clean !== "boolean" ||
    typeof data.frames !== "number" ||
    typeof data.verified !== "boolean" ||
    typeof data.same !== "boolean" ||
    !Array.isArray(data.pageErrors) ||
    !Array.isArray(data.differences)
  )
    throw new TypeError("render report missing fields");
  const pageErrors = data.pageErrors.map((e) => {
    if (typeof e !== "string") throw new TypeError("pageError must be string");
    return e;
  });
  const differences = data.differences.map((d) => {
    if (typeof d !== "string") throw new TypeError("difference must be string");
    return d;
  });
  const base = {
    clean: data.clean,
    frames: data.frames,
    pageErrors,
    verified: data.verified,
    same: data.same,
    differences,
  };
  if (data.sheet === undefined) return base;
  if (typeof data.sheet !== "string") throw new TypeError("sheet must be string");
  return { ...base, sheet: data.sheet };
}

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

      expect(first.frames).toBe(10);
      expect(first.clean).toBe(true);
      expect(first.pageErrors).toEqual([]);
      expect(first.verified).toBe(false);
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

  it("verifies determinism in two passes when verify is true", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-verify-"));
    try {
      const report = await renderPage(ROOT, "test/tools/pages/reel.html", {
        ms: 300,
        fps: 30,
        width: 320,
        height: 80,
        out: join(out, "frames"),
        verify: true,
      });

      expect(report).toEqual({
        clean: true,
        frames: 10,
        pageErrors: [],
        verified: true,
        same: true,
        differences: [],
      });
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("reports non-deterministic frames when verify is true", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-render-rand-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body style="margin:0"><div id="d" style="width:40px;height:40px;background:#f00"></div><script>requestAnimationFrame(() => { document.getElementById("d").style.transform = "translateX(" + Math.round(Math.random() * 200) + "px)"; });</script></body></html>`,
      );
      const report = await renderPage(dir, "index.html", {
        ms: 60,
        fps: 30,
        width: 320,
        height: 80,
        out: join(dir, "frames"),
        verify: true,
      });

      expect(report.clean).toBe(false);
      expect(report.verified).toBe(true);
      expect(report.same).toBe(false);
      expect(report.differences.length).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("fails clean and reports pageErrors when the page throws", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-render-err-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body><script>throw new Error("boom in page");</script></body></html>`,
      );
      const report = await renderPage(dir, "index.html", {
        ms: 60,
        fps: 30,
        width: 320,
        height: 80,
        out: join(dir, "frames"),
      });

      expect(report.clean).toBe(false);
      expect(report.pageErrors.some((e) => e.includes("boom in page"))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("writes a contact sheet PNG when sheet is given", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-sheet-"));
    const sheetPath = join(out, "nested", "sheet.png");
    try {
      const report = await renderPage(ROOT, "test/tools/pages/reel.html", {
        ms: 300,
        fps: 30,
        width: 320,
        height: 80,
        out: join(out, "frames"),
        sheet: sheetPath,
      });
      const bytes = await readFile(sheetPath);

      expect(report.clean).toBe(true);
      expect(report.sheet).toBe(sheetPath);
      expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("runs gerak render --verify --sheet from the CLI regardless of flag placement", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-cli-"));
    const sheetPath = join(out, "sheet.png");
    try {
      const run = spawnSync(
        process.execPath,
        [
          "dist/tools/bin.js",
          "render",
          "--verify",
          ROOT,
          "test/tools/pages/reel.html",
          "--ms",
          "300",
          "--fps",
          "30",
          "--size",
          "320x80",
          "--out",
          join(out, "frames"),
          "--sheet",
          sheetPath,
        ],
        { cwd: ROOT, encoding: "utf8" },
      );

      expect(run.status, run.stderr).toBe(0);
      const report = parseRenderReport(run.stdout.trim());
      expect(report).toEqual({
        clean: true,
        frames: 10,
        pageErrors: [],
        verified: true,
        same: true,
        differences: [],
        sheet: sheetPath,
      });
      const bytes = await readFile(sheetPath);
      expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });
});
