import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, parseRenderReport } from "./fixtures.ts";
import { renderPage } from "../../src/tools/index.ts";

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
        `<!doctype html><html><body style="margin:0;font:16px monospace"><div id="d"></div><script>requestAnimationFrame(() => { document.getElementById("d").textContent = String(Math.random()); });</script></body></html>`,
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
        seam: "bytes",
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
      expect(report.seam).toBe("bytes");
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
        seam: "bytes",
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
        seam: "bytes",
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("E80: passes loop check with seam poses on a seamless looping timeline", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-loop-poses-pass-"));
    try {
      const report = await renderPage(ROOT, "test/tools/pages/loop-seamless.html", {
        ms: 300,
        fps: 30,
        width: 320,
        height: 80,
        out: join(out, "frames"),
        loop: true,
      });

      expect(report.clean).toBe(true);
      expect(report.looped).toBe(true);
      expect(report.seam).toBe("poses");
      expect(report.differences).toEqual([]);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("E80: reports a seam jump on a looping timeline whose element wraps", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-loop-poses-fail-"));
    try {
      const report = await renderPage(ROOT, "test/tools/pages/loop-jump.html", {
        ms: 300,
        fps: 30,
        width: 320,
        height: 80,
        out: join(out, "frames"),
        loop: true,
      });

      expect(report.clean).toBe(false);
      expect(report.looped).toBe(false);
      expect(report.seam).toBe("poses");
      expect(
        report.differences.some(
          (d) =>
            d.includes("dot#1") && d.includes("position") && d.includes("jumps at the loop seam"),
        ),
      ).toBe(true);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("E80: skips the seam step when the wrapping element is cut at scene time 0", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-loop-poses-cut-"));
    try {
      const report = await renderPage(ROOT, "test/tools/pages/loop-cut.html", {
        ms: 300,
        fps: 30,
        width: 320,
        height: 80,
        out: join(out, "frames"),
        loop: true,
      });

      expect(report.clean).toBe(true);
      expect(report.looped).toBe(true);
      expect(report.seam).toBe("poses");
      expect(report.differences).toEqual([]);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("E80: fails loop check when a looping timeline has fewer than 6 frames below ms", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-loop-poses-short-"));
    try {
      const report = await renderPage(ROOT, "test/tools/pages/loop-seamless.html", {
        ms: 150,
        fps: 30,
        width: 320,
        height: 80,
        out: join(out, "frames"),
        loop: true,
      });

      expect(report.clean).toBe(false);
      expect(report.looped).toBe(false);
      expect(report.seam).toBe("poses");
      expect(report.differences).toContain("loop check requires at least 6 frames below ms");
    } finally {
      await rm(out, { recursive: true, force: true });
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

  it("E86: render --verify and --loop pass on a looping timeline with timed remove", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-remove-at-"));
    try {
      const report = await renderPage(ROOT, "test/tools/pages/remove-at.html", {
        ms: 2000,
        fps: 10,
        width: 320,
        height: 160,
        out: join(out, "frames"),
        verify: true,
        loop: true,
      });

      expect(report.clean).toBe(true);
      expect(report.pageErrors).toEqual([]);
      expect(report.verified).toBe(true);
      expect(report.same).toBe(true);
      expect(report.looped).toBe(true);
      expect(report.differences).toEqual([]);
    } finally {
      await rm(out, { recursive: true, force: true });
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
      ).rejects.toThrow(/ready\(\) promises did not settle in 200 ms.*requestAnimationFrame/i);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
