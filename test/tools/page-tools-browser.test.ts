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
  serve,
} from "../../src/tools/index.ts";
import { launch, launchArgs, READ, virtualSession } from "../../src/tools/page.ts";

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
        { cwd: ROOT, encoding: "utf8", timeout: 120_000 },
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
        { cwd: ROOT, encoding: "utf8", timeout: 120_000 },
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
        { cwd: ROOT, encoding: "utf8", timeout: 120_000 },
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

describe("E38: a page with a Three.js scene", () => {
  const THREE_PAGE = "test/tools/pages/three.html";

  it("launches every Chromium with software WebGL, and the deterministic one with frame control", () => {
    const webgl = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

    expect(launchArgs(false)).toEqual(webgl);
    expect(launchArgs(true)).toEqual([
      ...webgl,
      "--deterministic-mode",
      "--enable-begin-frame-control",
    ]);
    expect(launchArgs(true)).not.toContain("--disable-gpu");
  });

  it("renders twice to the same bytes under --verify, with no page error", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-three-"));
    try {
      const report = await renderPage(ROOT, THREE_PAGE, {
        ms: 300,
        fps: 30,
        width: 320,
        height: 180,
        out: join(out, "frames"),
        verify: true,
      });
      const names = (await readdir(join(out, "frames"))).sort();
      const first = await readFile(join(out, "frames", names[0] ?? ""));
      const last = await readFile(join(out, "frames", names.at(-1) ?? ""));

      expect(report.pageErrors).toEqual([]);
      expect(report.verified).toBe(true);
      expect(report.same).toBe(true);
      expect(report.differences).toEqual([]);
      expect(report.clean).toBe(true);
      expect(first.equals(last)).toBe(false);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("is loaded by check and replay with no page error", async () => {
    const script = parseScript(
      JSON.stringify({ track: "[data-slot]", name: "data-slot", bursts: [[]], settle: 400 }),
    );
    const checked = await checkPage(ROOT, THREE_PAGE, script);
    const replayed = await replayPage(ROOT, THREE_PAGE, script);

    expect(checked.slow.pageErrors).toEqual([]);
    expect(checked.overlapping.pageErrors).toEqual([]);
    expect(checked.clean).toBe(true);
    expect(replayed.differences).toEqual([]);
    expect(replayed.same).toBe(true);
  });

  it("draws a cookie put on a DOM slot within 1 px of the slot's centre at pixel ratio 2", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      await page.goto(new URL(THREE_PAGE, served.url).href, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const found: unknown = await page.evaluate(() => {
        const check: unknown = Reflect.get(window, "__threeCheck");
        return typeof check === "function" ? Reflect.apply(check, window, []) : undefined;
      });

      expect(errors).toEqual([]);
      if (!isRecord(found) || !isRecord(found.drawn) || !isRecord(found.slot))
        throw new TypeError("__threeCheck found no drawn cookie");
      const { drawn: projected, slot } = found;
      if (
        typeof projected.x !== "number" ||
        typeof projected.y !== "number" ||
        typeof projected.count !== "number" ||
        typeof slot.x !== "number" ||
        typeof slot.y !== "number"
      )
        throw new TypeError("__threeCheck returned no numbers");
      expect(projected.count).toBeGreaterThan(0);
      expect(found.pixelRatio).toBe(2);
      expect(found.bufferWidth).toBe(2 * Number(found.clientWidth));
      expect(Math.hypot(projected.x - slot.x, projected.y - slot.y)).toBeLessThan(1);
    } finally {
      await browser.close();
      await served.close();
    }
  });
});

describe("E42: a canvas particle page", () => {
  const CANVAS_PAGE = "test/tools/pages/canvas.html";

  it("renders twice to the same bytes under --verify, with no page error", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-canvas-"));
    try {
      const report = await renderPage(ROOT, CANVAS_PAGE, {
        ms: 300,
        fps: 30,
        width: 320,
        height: 180,
        out: join(out, "frames"),
        verify: true,
      });
      const names = (await readdir(join(out, "frames"))).sort();
      const first = await readFile(join(out, "frames", names[0] ?? ""));
      const last = await readFile(join(out, "frames", names.at(-1) ?? ""));

      expect(report.pageErrors).toEqual([]);
      expect(report.verified).toBe(true);
      expect(report.same).toBe(true);
      expect(report.differences).toEqual([]);
      expect(report.clean).toBe(true);
      expect(first.equals(last)).toBe(false);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });
});

describe("E25: loaded() awaits window.__gerakReady before frame 0", () => {
  it("waits for ready promises (including chained ones) before rendering frame 0", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-ready-pass-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body style="margin:0;background:#000"><div id="m" style="width:80px;height:80px;background:#000"></div><script>
          window.__gerakReady = [
            new Promise((resolve) => setTimeout(() => {
              window.__gerakReady.push(new Promise((done) => setTimeout(() => {
                document.getElementById("m").style.background = "#22c55e";
                done();
              }, 300)));
              resolve();
            }, 400)),
          ];
        </script></body></html>`,
      );
      await writeFile(
        join(dir, "expected.html"),
        `<!doctype html><html><body style="margin:0;background:#000"><div id="m" style="width:80px;height:80px;background:#22c55e"></div></body></html>`,
      );
      const options = { ms: 30, fps: 30, width: 120, height: 120 };
      const report = await renderPage(dir, "index.html", { ...options, out: join(dir, "got") });
      await renderPage(dir, "expected.html", { ...options, out: join(dir, "want") });

      expect(report.clean).toBe(true);
      const got = await readFile(join(dir, "got", "frame-00000.png"));
      const want = await readFile(join(dir, "want", "frame-00000.png"));
      expect(got.equals(want)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("records a rejected ready promise as a page error and fails clean", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-ready-reject-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body><script>
          window.__gerakReady = [
            new Promise((_, reject) => setTimeout(() => reject(new Error("asset failed")), 700)),
          ];
        </script></body></html>`,
      );
      const report = await renderPage(dir, "index.html", {
        ms: 30,
        fps: 30,
        width: 120,
        height: 120,
        out: join(dir, "frames"),
      });

      expect(report.clean).toBe(false);
      expect(report.pageErrors.some((e) => e.includes("asset failed"))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("throws the timeout message when a ready promise never settles", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-ready-timeout-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html><html><body><script>
          window.__gerakReady = [new Promise(() => {})];
        </script></body></html>`,
      );
      await expect(
        renderPage(dir, "index.html", {
          ms: 30,
          fps: 30,
          width: 120,
          height: 120,
          out: join(dir, "frames"),
          readyTimeoutMs: 200,
        }),
      ).rejects.toThrow(/ready\(\) promises did not settle in 15 s.*requestAnimationFrame/i);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("E26: scroll, hover and post-scroll clicks in checkPage and replayPage", () => {
  const scrollScript = () =>
    parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { scroll: 1, ms: 400 },
            { scroll: 0, after: 50, ms: 400 },
          ],
        ],
        settle: 200,
      }),
    );

  it("is clean scrolling 0 -> 1 -> 0 over plain, sticky, and scroll-driven elements", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/scroll.html", scrollScript());

    expect(report.clean).toBe(true);
    expect(report.slow.jumpsStaying).toBe(0);
    expect(report.overlapping.jumpsStaying).toBe(0);
  });

  it("reports a jump when an element steps 200 px at mid-scroll", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/scroll.html?jump=1", scrollScript());

    expect(report.clean).toBe(false);
    expect(report.slow.jumpsStaying).toBeGreaterThan(0);
    expect(report.slow.worst.some((j) => j.name === "driven")).toBe(true);
  });

  it("supports hover and clicking a target that only enters the viewport after a scroll", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { hover: "#hover-btn", after: 0 },
            { scroll: 1, after: 50, ms: 300 },
            { click: "#bottom-btn", after: 50 },
          ],
        ],
        settle: 200,
      }),
    );

    const check = await checkPage(ROOT, "test/tools/pages/scroll.html", script);
    expect(check.clean).toBe(true);

    const replay = await replayPage(ROOT, "test/tools/pages/scroll.html", script);
    expect(replay.same).toBe(true);
  });

  it("reports longestGap and idleFrames on real sessions without affecting clean", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/scroll.html", scrollScript());

    expect(report.clean).toBe(true);
    expect(report.slow.longestGap).toBeGreaterThan(0);
    expect(report.slow.idleFrames).toBe(0);
    expect(report.overlapping.longestGap).toBeGreaterThan(0);
    expect(report.overlapping.idleFrames).toBe(0);
  });

  it("supports --sizes on gerak check and gerak replay from the CLI", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-sizes-cli-"));
    const scriptPath = join(dir, "scroll.json");
    try {
      await writeFile(
        scriptPath,
        JSON.stringify({
          track: "[data-item]",
          name: "data-item",
          bursts: [
            [
              { scroll: 1, ms: 200 },
              { scroll: 0, after: 50, ms: 200 },
            ],
          ],
          settle: 200,
        }),
      );
      const checkRun = spawnSync(
        process.execPath,
        [
          join(ROOT, "dist/tools/bin.js"),
          "check",
          ROOT,
          "test/tools/pages/scroll.html",
          scriptPath,
          "--sizes",
          "1000x700,800x600",
        ],
        { cwd: ROOT, encoding: "utf8", timeout: 120_000 },
      );
      expect(checkRun.status, checkRun.stderr).toBe(0);
      const checkData: unknown = JSON.parse(checkRun.stdout.trim());
      expect(checkData).toMatchObject({
        clean: true,
        sizes: {
          "1000x700": { clean: true },
          "800x600": { clean: true },
        },
      });

      const replayRun = spawnSync(
        process.execPath,
        [
          join(ROOT, "dist/tools/bin.js"),
          "replay",
          ROOT,
          "test/tools/pages/scroll.html",
          scriptPath,
          "--sizes",
          "1000x700,800x600",
        ],
        { cwd: ROOT, encoding: "utf8", timeout: 120_000 },
      );
      expect(replayRun.status, replayRun.stderr).toBe(0);
      const replayData: unknown = JSON.parse(replayRun.stdout.trim());
      expect(replayData).toMatchObject({
        clean: true,
        sizes: {
          "1000x700": { same: true },
          "800x600": { same: true },
        },
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("E27: scrub(keyframes) on scrollValue passes checkPage and catches a keyframe step", () => {
  const scrollScript = () =>
    parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { scroll: 1, ms: 400 },
            { scroll: 0, after: 50, ms: 400 },
          ],
        ],
        settle: 200,
      }),
    );

  it("is clean scrolling 0 -> 1 -> 0 with smooth keyframes", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/scrub-scroll.html", scrollScript());

    expect(report.clean).toBe(true);
    expect(report.slow.jumpsStaying).toBe(0);
    expect(report.slow.idleFrames).toBeLessThanOrEqual(1);
  });

  it("reports a jump when keyframes step 300 px at equal at", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/scrub-scroll.html?step=1",
      scrollScript(),
    );

    expect(report.clean).toBe(false);
    expect(report.slow.jumpsStaying).toBeGreaterThan(0);
  });
});

describe("E45: virtualSession waits one real browser frame after each scroll step", () => {
  it("delivers every scroll event to a page with slow frames", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-scroll-slow-"));
    try {
      await writeFile(
        join(dir, "index.html"),
        `<!doctype html>
<html>
<body style="margin:0;height:2000px">
  <canvas id="gl" width="1280" height="800" style="position:fixed;top:0;left:0"></canvas>
  <div data-box="a" style="position:fixed;top:10px;left:0;width:20px;height:20px;background:#000"></div>
  <script>
    const box = document.querySelector('[data-box="a"]');
    const gl = document.getElementById("gl").getContext("webgl");
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, "precision mediump float;uniform float u;void main(){float v=u;for(int i=0;i<600;i++)v=sin(v+float(i)*0.01);gl_FragColor=vec4(v,0.2,0.4,1.);}"));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uLoc = gl.getUniformLocation(prog, "u");
    let seenScroll = 0;
    let lastScrollY = -1;
    window.addEventListener("scroll", () => {
      const el = document.scrollingElement;
      const range = Math.max(1, el.scrollHeight - el.clientHeight);
      seenScroll = el.scrollTop / range;
    });
    const tick = () => {
      if (window.scrollY !== lastScrollY) {
        lastScrollY = window.scrollY;
        gl.uniform1f(uLoc, seenScroll);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.flush();
      }
      box.style.transform = "translateX(" + (seenScroll * 400) + "px)";
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  </script>
</body>
</html>`,
      );
      const script = parseScript(
        JSON.stringify({
          track: "[data-box]",
          name: "data-box",
          bursts: [[{ scroll: 1, ms: 300 }]],
          settle: 50,
        }),
      );
      const served = await serve(dir);
      const browser = await launch();
      try {
        const session = await virtualSession(
          browser,
          new URL("index.html", served.url).href,
          script,
          60,
        );
        expect(session.errors).toEqual([]);
        const scrolled = session.frames.filter((f) => (f.scrollY ?? 0) > 0);
        expect(scrolled.length).toBeGreaterThan(0);
        for (const frame of scrolled) {
          const expectedX = 10 + ((frame.scrollY ?? 0) / 1200) * 400;
          expect(frame.seen.a?.x).toBeCloseTo(expectedX, 0);
        }
      } finally {
        await browser.close();
        await served.close();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("E46: check and replay follow Three.js objects", () => {
  it("projects written objects to canvas CSS px and skips hidden ones", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.addInitScript(READ);
      await page.goto(new URL("test/tools/pages/three-follow.html", served.url).href, {
        waitUntil: "networkidle",
      });
      const result = await page.evaluate(() => {
        const expectedFn: unknown = Reflect.get(window, "__expected");
        const readFn: unknown = Reflect.get(window, "__gerakRead");
        if (typeof expectedFn !== "function" || typeof readFn !== "function") return null;
        const expected: unknown = Reflect.apply(expectedFn, window, []);
        const seen: unknown = Reflect.apply(readFn, window, [
          undefined,
          undefined,
          undefined,
          ["cube", "ghost"],
        ]);
        if (typeof expected !== "object" || expected === null) return null;
        if (typeof seen !== "object" || seen === null) return null;
        const expX: unknown = Reflect.get(expected, "x");
        const expY: unknown = Reflect.get(expected, "y");
        const expKey: unknown = Reflect.get(expected, "key");
        if (typeof expX !== "number" || typeof expY !== "number" || typeof expKey !== "string")
          return null;
        const keys = Object.keys(seen);
        const entry: unknown = Reflect.get(seen, expKey);
        const gotX: unknown =
          typeof entry === "object" && entry !== null ? Reflect.get(entry, "x") : undefined;
        const gotY: unknown =
          typeof entry === "object" && entry !== null ? Reflect.get(entry, "y") : undefined;
        return { expX, expY, expKey, keys, gotX, gotY };
      });
      expect(result).not.toBeNull();
      if (result === null) return;
      expect(result.keys).toEqual([result.expKey]);
      expect(typeof result.gotX).toBe("number");
      expect(typeof result.gotY).toBe("number");
      if (typeof result.gotX === "number" && typeof result.gotY === "number") {
        expect(Math.abs(result.gotX - result.expX)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(result.gotY - result.expY)).toBeLessThanOrEqual(0.5);
      }
      await page.close();
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("checkPage reports a jump on snap and is clean on ease", async () => {
    const script = parseScript(
      JSON.stringify({ three: ["cube"], bursts: [[["#go", 0]]], settle: 900 }),
    );
    const snapped = await checkPage(ROOT, "test/tools/pages/three-follow.html?snap=1", script);
    expect(snapped.clean).toBe(false);
    expect(snapped.slow.worst.some((jump) => jump.name.startsWith("cube#"))).toBe(true);

    const eased = await checkPage(ROOT, "test/tools/pages/three-follow.html", script);
    expect(eased.clean).toBe(true);
    expect(eased.slow.followed).toBe(1);
  });

  it("replayPage matches across runs and frame rates on the easing page", async () => {
    const script = parseScript(
      JSON.stringify({ three: ["cube"], bursts: [[["#go", 0]]], settle: 900 }),
    );
    const report = await replayPage(ROOT, "test/tools/pages/three-follow.html", script);
    expect(report.same).toBe(true);
    expect(report.frames).toBeGreaterThan(0);
  });

  it("a DOM-only script without three follows only the DOM element", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-box]",
        name: "data-box",
        bursts: [[["#go", 0]]],
        settle: 900,
      }),
    );
    const report = await checkPage(ROOT, "test/tools/pages/three-follow.html", script);
    expect(report.clean).toBe(true);
    expect(report.slow.followed).toBe(1);
  });
});

describe("E47: probe and frame steps in check", () => {
  const PROBE_PAGE = "test/tools/pages/probe.html";

  it("reports probes by label with all six fields, motion, ancestor opacity, and hidden state", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { scroll: 0.5, ms: 300 },
            { probe: "scrolled" },
            { click: "#move", after: 50 },
            { probe: "mid", after: 150 },
            { probe: "end", after: 600 },
          ],
        ],
        settle: 300,
      }),
    );

    const report = await checkPage(ROOT, PROBE_PAGE, script);
    expect(report.clean).toBe(true);
    expect(report.probes).toBeDefined();
    if (report.probes === undefined) return;

    expect(Object.keys(report.probes)).toEqual(["scrolled", "mid", "end"]);
    for (const label of ["scrolled", "mid", "end"]) {
      const seen = report.probes[label];
      expect(seen).toBeDefined();
      if (seen === undefined) continue;
      for (const key of ["mover", "faded", "hidden", "scrolled"]) {
        const entry = seen[key];
        expect(entry).toBeDefined();
        if (entry === undefined) continue;
        expect(typeof entry.x).toBe("number");
        expect(typeof entry.y).toBe("number");
        expect(typeof entry.width).toBe("number");
        expect(typeof entry.height).toBe("number");
        expect(typeof entry.opacity).toBe("number");
        expect(typeof entry.hidden).toBe("boolean");
      }
    }

    const midMover = report.probes.mid?.mover;
    const endMover = report.probes.end?.mover;
    expect(midMover).toBeDefined();
    expect(endMover).toBeDefined();
    if (midMover !== undefined && endMover !== undefined) {
      expect(midMover.x).not.toBe(endMover.x);
      expect(endMover.x).toBeGreaterThan(midMover.x);
    }
    expect(report.probes.end?.faded?.opacity).toBe(0.5);
    expect(report.probes.end?.faded?.hidden).toBe(false);
    expect(report.probes.end?.hidden?.hidden).toBe(true);
    expect(report.probes.end?.hidden?.opacity).toBe(0);
  });

  it("matches the frame read at the probe's moment in virtualSession", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { scroll: 0.5, ms: 300 },
            { probe: "scrolled" },
            { click: "#move", after: 50 },
            { probe: "mid", after: 150 },
            { probe: "end", after: 600 },
          ],
        ],
        settle: 300,
      }),
    );

    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const session = await virtualSession(
        browser,
        new URL(PROBE_PAGE, served.url).href,
        script,
        60,
      );
      expect(session.errors).toEqual([]);
      const endProbe = session.probes?.find((probe) => probe.label === "end");
      expect(endProbe).toBeDefined();
      if (endProbe === undefined) return;
      const frame = [...session.frames].reverse().find((f) => f.t <= endProbe.at);
      expect(frame).toBeDefined();
      if (frame === undefined) return;
      for (const [name, entry] of Object.entries(endProbe.seen)) {
        if (entry.hidden) continue;
        const place = frame.seen[name];
        expect(place).toBeDefined();
        if (place === undefined) continue;
        expect(Math.abs(entry.x - place.x)).toBeLessThanOrEqual(0.05);
        expect(Math.abs(entry.y - place.y)).toBeLessThanOrEqual(0.05);
      }
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("omits probes when the script has no probe or frame steps", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { scroll: 0.5, ms: 300 },
            { click: "#move", after: 50 },
          ],
        ],
        settle: 300,
      }),
    );

    const report = await checkPage(ROOT, PROBE_PAGE, script);
    expect(report.clean).toBe(true);
    expect("probes" in report).toBe(false);
    expect("probeErrors" in report).toBe(false);
  });

  it("probes Three.js objects with projected width/height and opacity, including hidden ones", async () => {
    const script = parseScript(
      JSON.stringify({
        three: ["cube", "ghost"],
        bursts: [[{ probe: "start" }]],
        settle: 300,
      }),
    );

    const report = await checkPage(ROOT, "test/tools/pages/three-follow.html", script);
    expect(report.clean).toBe(true);
    const start = report.probes?.start;
    expect(start).toBeDefined();
    if (start === undefined) return;
    const cubeKey = Object.keys(start).find((k) => k.startsWith("cube#"));
    const ghostKey = Object.keys(start).find((k) => k.startsWith("ghost#"));
    expect(cubeKey).toBeDefined();
    expect(ghostKey).toBeDefined();
    if (cubeKey === undefined || ghostKey === undefined) return;
    const cube = start[cubeKey];
    const ghost = start[ghostKey];
    expect(cube?.width).toBeGreaterThan(0);
    expect(cube?.height).toBeGreaterThan(0);
    expect(cube?.opacity).toBe(1);
    expect(cube?.hidden).toBe(false);
    expect(ghost?.hidden).toBe(true);
    expect(ghost?.opacity).toBe(0);
  });

  const frameScript = () =>
    parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { frame: "top" },
            { scroll: 0.5, ms: 300 },
            { frame: "scrolled" },
            { click: "#move", after: 50 },
            { frame: "moved", after: 600 },
          ],
        ],
        settle: 300,
      }),
    );

  it("writes a labelled contact sheet PNG with three tiles for frame steps", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-check-sheet-"));
    const sheetPath = join(dir, "sheet.png");
    try {
      const report = await checkPage(ROOT, PROBE_PAGE, frameScript(), undefined, {
        sheet: sheetPath,
      });

      expect(report.clean).toBe(true);
      expect(report.sheet).toBe(sheetPath);
      const bytes = await readFile(sheetPath);
      expect(bytes.subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
      expect(bytes.readUInt32BE(16)).toBe(3 * (420 + 12) + 12);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("captures distinct PNGs at increasing times in virtualSession", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const session = await virtualSession(
        browser,
        new URL(PROBE_PAGE, served.url).href,
        frameScript(),
        60,
      );
      expect(session.errors).toEqual([]);
      const shots = session.shots;
      expect(shots).toBeDefined();
      if (shots === undefined) return;
      expect(shots.map((s) => s.label)).toEqual(["top", "scrolled", "moved"]);
      expect(shots[0]?.at).toBeLessThan(shots[1]?.at ?? -1);
      expect(shots[1]?.at).toBeLessThan(shots[2]?.at ?? -1);
      expect(shots[0]?.png.equals(shots[1]?.png ?? Buffer.alloc(0))).toBe(false);
      expect(shots[1]?.png.equals(shots[2]?.png ?? Buffer.alloc(0))).toBe(false);
      expect(shots[0]?.png.equals(shots[2]?.png ?? Buffer.alloc(0))).toBe(false);
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("draws a Three.js scene into a frame screenshot", async () => {
    const script = parseScript(
      JSON.stringify({
        three: ["cube"],
        bursts: [[{ frame: "start" }]],
        settle: 100,
      }),
    );
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const session = await virtualSession(
        browser,
        new URL("test/tools/pages/three-follow.html", served.url).href,
        script,
        60,
      );
      expect(session.errors).toEqual([]);
      const shot = session.shots?.[0];
      expect(shot).toBeDefined();
      if (shot === undefined) return;
      const page = await browser.newPage();
      try {
        await page.setContent(
          `<img id="shot" src="data:image/png;base64,${shot.png.toString("base64")}" />`,
        );
        const matches = await page.evaluate(async () => {
          const img = document.getElementById("shot");
          if (!(img instanceof HTMLImageElement)) return 0;
          await img.decode();
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext("2d");
          if (ctx === null) return 0;
          ctx.drawImage(img, 0, 0);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let count = 0;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i] ?? 0;
            const g = data[i + 1] ?? 0;
            const b = data[i + 2] ?? 0;
            if (Math.abs(r - 0x38) <= 40 && Math.abs(g - 0xbd) <= 40 && Math.abs(b - 0xf8) <= 40)
              count += 1;
          }
          return count;
        });
        expect(matches).toBeGreaterThan(100);
      } finally {
        await page.close();
      }
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("rejects checkPage with sheet when the script has no frame step and writes no file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-check-noframe-"));
    const sheetPath = join(dir, "sheet.png");
    try {
      const script = parseScript(
        JSON.stringify({
          track: "[data-item]",
          name: "data-item",
          bursts: [[{ click: "#move", after: 0 }]],
          settle: 200,
        }),
      );
      await expect(
        checkPage(ROOT, PROBE_PAGE, script, undefined, { sheet: sheetPath }),
      ).rejects.toThrow(new TypeError("gerak: --sheet needs a frame step in the script"));
      await expect(readFile(sheetPath)).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("runs gerak check --sheet from the CLI", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-check-sheet-cli-"));
    const scriptPath = join(dir, "script.json");
    const sheetPath = join(dir, "s.png");
    try {
      await writeFile(
        scriptPath,
        JSON.stringify({
          track: "[data-item]",
          name: "data-item",
          bursts: [
            [
              { frame: "top" },
              { scroll: 0.5, ms: 300 },
              { frame: "scrolled" },
              { click: "#move", after: 50 },
              { frame: "moved", after: 600 },
            ],
          ],
          settle: 300,
        }),
      );
      const run = spawnSync(
        process.execPath,
        [
          join(ROOT, "dist/tools/bin.js"),
          "check",
          ROOT,
          PROBE_PAGE,
          scriptPath,
          "--sheet",
          sheetPath,
        ],
        { cwd: ROOT, encoding: "utf8" },
      );

      expect(run.status, run.stderr).toBe(0);
      const bytes = await readFile(sheetPath);
      expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
