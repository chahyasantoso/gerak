import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkPage, parseScript, replayPage, serve } from "../../src/tools/index.ts";
import { launch, virtualSession } from "../../src/tools/page.ts";
import { ROOT } from "./fixtures.ts";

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

  it("is clean scrolling 0 -> 1 -> 0 over plain, scroll-driven, and sticky elements, the sticky one unpinning mid-scroll", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/scroll.html", scrollScript());

    expect(report.clean).toBe(true);
    expect(report.jumps).toEqual([]);
  });

  it("reports a jump when an element steps 200 px at mid-scroll", async () => {
    const report = await checkPage(ROOT, "test/tools/pages/scroll.html?jump=1", scrollScript());

    expect(report.clean).toBe(false);
    expect(report.jumps.some((j) => j.node === "driven" && j.box.width > 0)).toBe(true);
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

  it("reports frame counts and idleFrames under --diagnostics without affecting clean", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/scroll.html",
      scrollScript(),
      undefined,
      {
        real: true,
        diagnostics: true,
      },
    );

    expect(report.clean).toBe(true);
    expect(report.passes).toEqual(["slow", "overlapping", "real"]);
    expect(report.diagnostics?.slow?.frames).toBeGreaterThan(0);
    expect(report.diagnostics?.overlapping?.frames).toBeGreaterThan(0);
    expect(report.diagnostics?.real?.frames).toBeGreaterThan(0);
    expect(report.diagnostics?.real?.idleFrames).toBe(0);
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
    const report = await checkPage(
      ROOT,
      "test/tools/pages/scrub-scroll.html",
      scrollScript(),
      undefined,
      { real: true, diagnostics: true },
    );

    expect(report.clean).toBe(true);
    expect(report.jumps).toEqual([]);
    expect(report.diagnostics?.real?.idleFrames).toBeLessThanOrEqual(1);
  });

  it("reports a jump when keyframes step 300 px at equal at", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/scrub-scroll.html?step=1",
      scrollScript(),
    );

    expect(report.clean).toBe(false);
    expect(report.jumps.length).toBeGreaterThan(0);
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

describe("E49: check is clean on scroll-driven motion the scroll explains", () => {
  const leadScript = (ms: number) =>
    parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [[{ scroll: 1, ms }], [{ scroll: 0, ms }]],
        settle: 300,
      }),
    );

  it("is clean when a 500 ms frame interrupts the scroll", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/scroll-slow.html?stall=1",
      leadScript(1000),
      undefined,
      { real: true },
    );

    expect(report.jumps).toEqual([]);
    expect(report.info).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("is clean at full speed when the page answers the scroll a frame late", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/scroll-slow.html?busy=0",
      leadScript(400),
      undefined,
      { real: true },
    );

    expect(report.jumps).toEqual([]);
    expect(report.info).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("reports the element stepping 600 px at mid-scroll, stalled or at full speed", async () => {
    const reports = await Promise.all([
      checkPage(ROOT, "test/tools/pages/scroll-slow.html?stall=1&jump=1", leadScript(1000)),
      checkPage(ROOT, "test/tools/pages/scroll-slow.html?busy=0&jump=1", leadScript(400)),
    ]);

    for (const report of reports) expect(report.jumps.length).toBeGreaterThan(0);
  });

  it("E79: sweeps a sideways scroll page cleanly with axis 'x' and reports a planted jump", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { probe: "start" },
            { scroll: 1, axis: "x", ms: 400 },
            { probe: "end", after: 50 },
            { scroll: 0, axis: "x", after: 50, ms: 400 },
          ],
        ],
        settle: 200,
      }),
    );

    const clean = await checkPage(ROOT, "test/tools/pages/sideways.html", script);
    expect(clean.clean).toBe(true);
    expect(clean.followed.elements).toBeGreaterThan(0);
    expect(clean.jumps).toEqual([]);
    const startY = clean.probes?.["start"]?.["driven"]?.y;
    const endY = clean.probes?.["end"]?.["driven"]?.y;
    expect(startY).toBeDefined();
    expect(endY).toBeDefined();
    expect(Math.abs((endY ?? 0) - (startY ?? 0))).toBeGreaterThan(100);

    const jumpy = await checkPage(ROOT, "test/tools/pages/sideways.html?jump=1", script);
    expect(jumpy.clean).toBe(false);
    expect(jumpy.jumps.some((j) => j.node === "driven")).toBe(true);
  });
});
