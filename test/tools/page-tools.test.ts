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
  const base: { -readonly [K in keyof RenderReport]: RenderReport[K] } = {
    clean: data.clean,
    frames: data.frames,
    pageErrors,
    verified: data.verified,
    same: data.same,
    differences,
  };
  if (data.looped !== undefined) {
    if (typeof data.looped !== "boolean") throw new TypeError("looped must be boolean");
    base.looped = data.looped;
  }
  if (data.sheet !== undefined) {
    if (typeof data.sheet !== "string") throw new TypeError("sheet must be string");
    base.sheet = data.sheet;
  }
  return base;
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

  it("captures frame 0 and stays byte-identical on a static page", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-render-static-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body style="margin:0;background:#123456"><div style="width:40px;height:40px;border-radius:8px;background:#38bdf8"></div></body></html>`,
      );
      const options = { ms: 100, fps: 30, width: 320, height: 80 };
      const first = await renderPage(dir, "index.html", { ...options, out: join(dir, "a") });
      const second = await renderPage(dir, "index.html", { ...options, out: join(dir, "b") });

      expect(first.clean).toBe(true);
      expect(second.clean).toBe(true);
      expect(first.frames).toBe(4);
      const names = (await readdir(join(dir, "a"))).sort();
      expect(names).toHaveLength(4);
      for (const name of names) {
        const pngA = await readFile(join(dir, "a", name));
        const pngB = await readFile(join(dir, "b", name));
        expect(pngA.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
        expect(pngA.equals(pngB)).toBe(true);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("matches byte-for-byte across separate browser launches for scaled rounded elements", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-render-compositor-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body style="margin:0;background:#0f172a;position:relative">
          <div id="wrap"></div>
          <script>
            const wrap = document.getElementById("wrap");
            const nodes = Array.from({ length: 6 }, (_, i) => {
              const d = document.createElement("div");
              d.style.cssText = "position:absolute;left:0;top:0;width:48px;height:48px;border-radius:10px;will-change:transform,opacity;background:#38bdf8";
              wrap.appendChild(d);
              return d;
            });
            const draw = (t) => {
              nodes.forEach((d, i) => {
                const u = Math.min(1, t / 400);
                const x = 40 + i * 44;
                const y = 70 - u * 18;
                const s = 1 + u * (0.4 + i * 0.25);
                const r = u * 35 * (i % 2 === 0 ? 1 : -1);
                d.style.transform = \`translate(\${x}px, \${y}px) rotate(\${r}deg) scaleY(\${s})\`;
                d.style.opacity = String(0.6 + 0.4 * u);
              });
              requestAnimationFrame(draw);
            };
            requestAnimationFrame(draw);
          </script>
        </body></html>`,
      );
      const options = { ms: 400, fps: 30, width: 320, height: 160 };
      const first = await renderPage(dir, "index.html", { ...options, out: join(dir, "a") });
      const second = await renderPage(dir, "index.html", { ...options, out: join(dir, "b") });

      expect(first.clean).toBe(true);
      expect(second.clean).toBe(true);
      const names = (await readdir(join(dir, "a"))).sort();
      expect(names).toHaveLength(13);
      for (const name of names) {
        const pngA = await readFile(join(dir, "a", name));
        const pngB = await readFile(join(dir, "b", name));
        expect(pngA.equals(pngB), `${name} differed across launches`).toBe(true);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("E18: passes loop check when frame 0 matches the final frame on a periodic page", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-render-loop-pass-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body style="margin:0;background:#0f172a"><div id="d" style="width:40px;height:40px;background:#38bdf8"></div><script>const d=document.getElementById("d");const draw=(t)=>{const x=Math.round(40+40*Math.cos((t/300)*Math.PI*2));d.style.transform=\`translate(\${x}px, 0px)\`;requestAnimationFrame(draw);};requestAnimationFrame(draw);</script></body></html>`,
      );
      const report = await renderPage(dir, "index.html", {
        ms: 300,
        fps: 30,
        width: 320,
        height: 80,
        out: join(dir, "frames"),
        loop: true,
      });

      expect(report).toEqual({
        clean: true,
        frames: 10,
        pageErrors: [],
        verified: false,
        same: true,
        looped: true,
        differences: [],
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("E18: fails loop check when frame 0 differs from the final frame", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-loop-fail-"));
    try {
      const report = await renderPage(ROOT, "test/tools/pages/reel.html", {
        ms: 300,
        fps: 30,
        width: 320,
        height: 80,
        out: join(out, "frames"),
        loop: true,
      });

      expect(report.clean).toBe(false);
      expect(report.same).toBe(true);
      expect(report.looped).toBe(false);
      expect(report.differences).toContain("frame 0 and final frame 9 differed");
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("E18: fails loop check when fewer than 2 frames are rendered", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-loop-short-"));
    try {
      const report = await renderPage(ROOT, "test/tools/pages/reel.html", {
        ms: 10,
        fps: 30,
        width: 320,
        height: 80,
        out: join(out, "frames"),
        loop: true,
      });

      expect(report.frames).toBe(1);
      expect(report.clean).toBe(false);
      expect(report.looped).toBe(false);
      expect(report.differences.some((d) => d.includes("at least 2 frames"))).toBe(true);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("E18: enforces --verify --loop exit codes from the CLI", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-render-loop-cli-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body style="margin:0;background:#0f172a"><div id="d" style="width:40px;height:40px;background:#38bdf8"></div><script>const d=document.getElementById("d");const draw=(t)=>{const x=Math.round(40+40*Math.cos((t/300)*Math.PI*2));d.style.transform=\`translate(\${x}px, 0px)\`;requestAnimationFrame(draw);};requestAnimationFrame(draw);</script></body></html>`,
      );
      const passRun = spawnSync(
        process.execPath,
        [
          join(ROOT, "dist/tools/bin.js"),
          "render",
          dir,
          "index.html",
          "--ms",
          "300",
          "--fps",
          "30",
          "--size",
          "320x80",
          "--out",
          join(dir, "frames-pass"),
          "--verify",
          "--loop",
        ],
        { cwd: ROOT, encoding: "utf8" },
      );

      expect(passRun.status, passRun.stderr).toBe(0);
      expect(parseRenderReport(passRun.stdout.trim())).toEqual({
        clean: true,
        frames: 10,
        pageErrors: [],
        verified: true,
        same: true,
        looped: true,
        differences: [],
      });

      const failRun = spawnSync(
        process.execPath,
        [
          join(ROOT, "dist/tools/bin.js"),
          "render",
          ROOT,
          "test/tools/pages/reel.html",
          "--ms",
          "300",
          "--fps",
          "30",
          "--size",
          "320x80",
          "--out",
          join(dir, "frames-fail"),
          "--verify",
          "--loop",
        ],
        { cwd: ROOT, encoding: "utf8" },
      );

      expect(failRun.status).toBe(1);
      expect(parseRenderReport(failRun.stdout.trim())).toMatchObject({
        clean: false,
        frames: 10,
        verified: true,
        same: true,
        looped: false,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
