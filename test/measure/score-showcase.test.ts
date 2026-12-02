import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCORER = join(ROOT, "measure", "score-showcase.mjs");

interface CheckpointResult {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
}

interface RenderResult {
  readonly pass: boolean;
  readonly detail: string;
}

interface ScoreReport {
  readonly clean: boolean;
  readonly frames: number;
  readonly pageErrors: readonly string[];
  readonly jumps: number;
  readonly worstJumps: readonly {
    readonly name: string;
    readonly px: number;
    readonly at: number;
  }[];
  readonly checkpoints: readonly CheckpointResult[];
  readonly render: RenderResult | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseReport(raw: string): ScoreReport {
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data)) throw new TypeError("report must be an object");
  if (
    typeof data.clean !== "boolean" ||
    typeof data.frames !== "number" ||
    typeof data.jumps !== "number" ||
    !Array.isArray(data.pageErrors) ||
    !Array.isArray(data.worstJumps) ||
    !Array.isArray(data.checkpoints)
  )
    throw new TypeError("report is missing required fields");
  const pageErrors = data.pageErrors.map((e) => {
    if (typeof e !== "string") throw new TypeError("pageError must be a string");
    return e;
  });
  const worstJumps = data.worstJumps.map((j) => {
    if (
      !isRecord(j) ||
      typeof j.name !== "string" ||
      typeof j.px !== "number" ||
      typeof j.at !== "number"
    )
      throw new TypeError("invalid jump entry");
    return { name: j.name, px: j.px, at: j.at };
  });
  const checkpoints = data.checkpoints.map((c) => {
    if (
      !isRecord(c) ||
      typeof c.name !== "string" ||
      typeof c.pass !== "boolean" ||
      typeof c.detail !== "string"
    )
      throw new TypeError("invalid checkpoint entry");
    return { name: c.name, pass: c.pass, detail: c.detail };
  });
  let render: RenderResult | null = null;
  if (data.render !== null) {
    if (
      !isRecord(data.render) ||
      typeof data.render.pass !== "boolean" ||
      typeof data.render.detail !== "string"
    )
      throw new TypeError("invalid render entry");
    render = { pass: data.render.pass, detail: data.render.detail };
  }
  return {
    clean: data.clean,
    frames: data.frames,
    pageErrors,
    jumps: data.jumps,
    worstJumps,
    checkpoints,
    render,
  };
}

function fixtureHtml(options: {
  readonly includeHelix: boolean;
  readonly teleportBall: boolean;
  readonly lingerTile: boolean;
}): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; width: 1280px; height: 720px; overflow: hidden; background: #0f172a; }
      #stage { position: relative; width: 1280px; height: 720px; }
      .part { position: absolute; left: 0; top: 0; }
      .letter { width: 56px; height: 72px; margin: -36px 0 0 -28px; color: #f8fafc; font: 700 64px/72px sans-serif; text-align: center; }
      .tile { width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 10px; background: #38bdf8; }
      .helix { width: 24px; height: 24px; margin: -12px 0 0 -12px; border-radius: 50%; background: #f472b6; }
      .ball { width: 28px; height: 28px; margin: -14px 0 0 -14px; border-radius: 50%; background: #fbbf24; }
      .paddle { width: 96px; height: 18px; margin: -9px 0 0 -48px; border-radius: 9px; background: #34d399; }
      .logo { width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 8px; background: #818cf8; }
      .pen { width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%; background: #f8fafc; }
      svg { position: absolute; left: 0; top: 0; width: 1280px; height: 720px; pointer-events: none; }
      #ink { stroke-dashoffset: calc(1 - var(--draw, 0)); }
    </style>
  </head>
  <body>
    <div id="stage">
      <svg viewBox="0 0 1280 720" width="1280" height="720">
        <path id="ink" data-part="ink" d="M 140 520 C 440 140, 840 600, 1140 220" stroke="#38bdf8" stroke-width="6" pathLength="1" stroke-dasharray="1" stroke-linecap="round" fill="none" />
      </svg>
    </div>
    <script>
      const OPTIONS = ${JSON.stringify(options)};
      const stage = document.getElementById("stage");
      const ink = document.getElementById("ink");
      const inkLen = ink.getTotalLength();

      const clamp = (v) => Math.max(0, Math.min(1, v));
      const seg = (t, a, b) => clamp((t - a) / (b - a));
      const mix = (a, b, u) => a + (b - a) * u;
      const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

      function make(tag, cls, part, text = "") {
        const el = document.createElement(tag);
        el.className = "part " + cls;
        el.dataset.part = part;
        if (text) el.textContent = text;
        stage.append(el);
        return el;
      }

      function place(el, x, y, opts = {}) {
        const s = opts.scale ?? 1;
        const sy = opts.scaleY ?? 1;
        const r = opts.rotate ?? 0;
        const o = opts.opacity ?? 1;
        el.style.transform = "translate(" + x + "px," + y + "px) rotate(" + r + "deg) scale(" + s + "," + (s * sy) + ")";
        el.style.opacity = String(o);
      }

      const letters = [..."SHOWCASE"].map((ch, i) => make("div", "letter", "letter-" + i, ch));
      const pen = make("div", "pen", "pen");
      const tiles = Array.from({ length: 24 }, (_, i) => make("div", "tile", "tile-" + i));
      const helix = OPTIONS.includeHelix
        ? Array.from({ length: 8 }, (_, i) => make("div", "helix", "helix-" + i))
        : [];
      const paddle = make("div", "paddle", "paddle");
      const ball = make("div", "ball", "ball");
      const logos = Array.from({ length: 6 }, (_, i) => make("div", "logo", "logo-" + i));

      const gridOrder = tiles
        .map((_, i) => {
          const x = 460 + (i % 6) * 72;
          const y = 272 + Math.floor(i / 6) * 72;
          return { i, d: Math.hypot(x - 640, y - 380) };
        })
        .sort((a, b) => a.d - b.d)
        .map((e) => e.i);
      const rankOf = Array(24);
      gridOrder.forEach((tileIdx, r) => { rankOf[tileIdx] = r; });

      const BARS = new Map([
        [3, { x: 240, y: 560, scaleY: 1.8, hit: 14500 }],
        [11, { x: 440, y: 520, scaleY: 3.2, hit: 15100 }],
        [19, { x: 640, y: 540, scaleY: 2.5, hit: 15700 }],
      ]);
      const RING = tiles.map((_, i) => i).filter((i) => !BARS.has(i));
      const ringPos = new Map();
      RING.forEach((i, idx) => ringPos.set(i, idx));

      function paddleAt(t) {
        let x = 1080;
        let y = 540;
        const uIn = ease(seg(t, 15900, 16400));
        x = mix(x, 820, uIn);
        y = mix(y, 324, uIn);
        const uCarry1 = ease(seg(t, 16400, 16750));
        x = mix(x, 920, uCarry1);
        y = mix(y, 270, uCarry1);
        const uCarry2 = ease(seg(t, 16750, 17200));
        x = mix(x, 760, uCarry2);
        y = mix(y, 210, uCarry2);
        const opacity = seg(t, 15900, 16020) * (1 - seg(t, 18960, 19400));
        const uOut = seg(t, 18960, 19400);
        return { x: x + 200 * uOut, y: y + 400 * uOut, opacity };
      }

      function render(t) {
        letters.forEach((el, i) => {
          const tDrop = i * 70;
          const uDrop = ease(seg(t, tDrop, tDrop + 600));
          const uSlide = ease(seg(t, 1800, 2700));
          const x = mix(416 + i * 64, 48 + i * 34, uSlide);
          const y = mix(mix(-80, 320, uDrop), 44, uSlide);
          const scale = mix(1, 0.52, uSlide);
          const uOut = seg(t, 19400 + i * 40, 19850 + i * 40);
          const opacity = seg(t, tDrop, tDrop + 120) * (1 - uOut);
          place(el, x - 400 * uOut, y, { scale, opacity });
        });

        const draw = ease(seg(t, 3000, 5000));
        ink.style.setProperty("--draw", String(draw));
        ink.style.opacity = String(seg(t, 2800, 3000) * (1 - seg(t, 5400, 5800)));
        const pt = ink.getPointAtLength(draw * inkLen);
        const penOut = seg(t, 5100, 5400);
        place(pen, pt.x, pt.y, { scale: 1 - penOut, opacity: seg(t, 2800, 3000) * (1 - penOut) });

        const spin = ((t - 9000) / 6000) * Math.PI * 2;
        tiles.forEach((el, i) => {
          const col = i % 6;
          const gx = 460 + col * 72;
          const gy = 272 + Math.floor(i / 6) * 72;
          const t0 = 5500 + rankOf[i] * 40;
          const enterScale = ease(seg(t, t0, t0 + 300));
          const wave = 24 * Math.sin(Math.PI * seg(t, 6800 + col * 200, 7300 + col * 200));
          const uGather = ease(seg(t, 9000, 10200));
          let tx = gx + wave;
          let ty = gy;
          let scaleY = 1;
          const bar = BARS.get(i);
          if (bar) {
            const a0 = (i / 24) * Math.PI * 2 + spin;
            const rx = 440 + 170 * Math.cos(a0);
            const ry = 380 + 170 * Math.sin(a0);
            const gxMix = mix(tx, rx, uGather);
            const gyMix = mix(ty, ry, uGather);
            const uBar = ease(seg(t, 10600, 11500));
            const dip = 28 * Math.sin(Math.PI * seg(t, bar.hit, bar.hit + 300));
            tx = mix(gxMix, bar.x, uBar);
            ty = mix(gyMix, bar.y, uBar) - 80 * 4 * uBar * (1 - uBar) + dip;
            scaleY = mix(1, bar.scaleY, uBar);
          } else {
            const uSpace = ease(seg(t, 10600, 11500));
            const a = mix((i / 24) * Math.PI * 2, (ringPos.get(i) / 21) * Math.PI * 2, uSpace) + spin;
            tx = mix(tx, 440 + 170 * Math.cos(a), uGather);
            ty = mix(ty, 380 + 170 * Math.sin(a), uGather);
          }
          const tOut = 18000 + i * 30;
          const uOut = OPTIONS.lingerTile && i === 0 ? 0 : seg(t, tOut, tOut + 500);
          const opacity = seg(t, t0, t0 + 80) * (1 - uOut);
          place(el, tx, ty + 600 * uOut, { scale: enterScale, scaleY, opacity });
        });

        helix.forEach((el, i) => {
          const tStart = 10000 + i * 250;
          const u = seg(t, tStart, tStart + 6000);
          const theta = Math.PI * 2 * 3 * u;
          const depth = (Math.sin(theta) + 1) / 2;
          const x = 980 + 110 * Math.cos(theta);
          const y = 600 - 460 * u;
          const tOut = 18720 + i * 30;
          const uOut = seg(t, tOut, tOut + 500);
          const opacity = (0.35 + 0.65 * depth) * seg(t, tStart, tStart + 200) * (1 - uOut);
          place(el, x, y + 500 * uOut, { scale: 0.65 + 0.45 * depth, opacity });
        });

        const pad = paddleAt(t);
        place(paddle, pad.x, pad.y, { opacity: pad.opacity });

        let bx = 40;
        let by = 380;
        if (t >= 14000 && t < 14500) {
          const u = seg(t, 14000, 14500);
          bx = mix(40, 240, u);
          by = mix(380, 496, u) - 90 * 4 * u * (1 - u);
        } else if (t >= 14500 && t < 15100) {
          const u = seg(t, 14500, 15100);
          bx = mix(240, 440, u);
          by = mix(496, 416, u) - 110 * 4 * u * (1 - u);
        } else if (t >= 15100 && t < 15700) {
          const u = seg(t, 15100, 15700);
          bx = mix(440, 640, u);
          by = mix(416, 456, u) - 90 * 4 * u * (1 - u);
        } else if (t >= 15700 && t < 16400) {
          const u = ease(seg(t, 15700, 16400));
          bx = mix(640, pad.x, u);
          by = mix(456, pad.y - 24, u) - 80 * 4 * u * (1 - u);
        } else if (t >= 16400 && t < 17200) {
          bx = pad.x;
          by = pad.y - 24;
        } else if (t >= 17200) {
          const u = seg(t, 17200, 17900);
          bx = pad.x + 420 * u;
          by = pad.y - 24 - 400 * u + 500 * u * u;
        }
        if (OPTIONS.teleportBall && t >= 15000 && t < 15500) bx += 200;
        const ballOpacity = seg(t, 14000, 14100) * (1 - seg(t, 17200, 17900));
        place(ball, bx, by, { opacity: ballOpacity });

        logos.forEach((el, i) => {
          const a = (i * Math.PI) / 3;
          const r = mix(360, 56, ease(seg(t, 19800, 21000)));
          const pulse = 1 + 0.15 * Math.sin(Math.PI * seg(t, 21100, 21700));
          const opacity = seg(t, 19800, 20000);
          place(el, 640 + r * Math.cos(a), 360 + r * Math.sin(a), { scale: pulse, opacity });
        });
      }

      function tick() {
        render(performance.now());
        requestAnimationFrame(tick);
      }
      render(performance.now());
      requestAnimationFrame(tick);
    </script>
  </body>
</html>`;
}

function runScorer(options: {
  readonly includeHelix: boolean;
  readonly teleportBall: boolean;
  readonly lingerTile: boolean;
  readonly renderCmd?: string;
}): { readonly code: number | null; readonly report: ScoreReport } {
  const dir = mkdtempSync(join(tmpdir(), "gerak-showcase-score-"));
  try {
    writeFileSync(join(dir, "index.html"), fixtureHtml(options));
    const args = [SCORER, dir, "index.html"];
    if (options.renderCmd !== undefined) args.push("--render-cmd", options.renderCmd);
    const run = spawnSync(process.execPath, args, {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 240_000,
    });
    return { code: run.status, report: parseReport(run.stdout.trim()) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("measure/score-showcase.mjs", () => {
  it("passes a smooth synthetic page that hits every act checkpoint", () => {
    const { code, report } = runScorer({
      includeHelix: true,
      teleportBall: false,
      lingerTile: false,
    });

    expect(report.frames).toBe(1321);
    expect(report.pageErrors).toEqual([]);
    expect(report.jumps, JSON.stringify(report.worstJumps)).toBe(0);
    for (const checkpoint of report.checkpoints) {
      expect(checkpoint.pass, `${checkpoint.name}: ${checkpoint.detail}`).toBe(true);
    }
    expect(report.render).toBeNull();
    expect(report.clean).toBe(true);
    expect(code).toBe(0);
  });

  it("fails a page with a ball jump, missing helix, and lingering tile", () => {
    const { code, report } = runScorer({
      includeHelix: false,
      teleportBall: true,
      lingerTile: true,
    });

    expect(code).toBe(1);
    expect(report.clean).toBe(false);
    expect(report.jumps).toBeGreaterThan(0);
    const byName = new Map(report.checkpoints.map((c) => [c.name, c]));
    expect(byName.get("helix")?.pass).toBe(false);
    expect(byName.get("finale-logo")?.pass).toBe(false);
  });

  it("passes --render-cmd when two renders write identical 661 frames", () => {
    const cmd = `node -e "const f=require('fs');f.mkdirSync('frames',{recursive:true});for(let i=0;i<661;i++)f.writeFileSync('frames/frame-'+String(i).padStart(5,'0')+'.png',String(i))"`;
    const { code, report } = runScorer({
      includeHelix: true,
      teleportBall: false,
      lingerTile: false,
      renderCmd: cmd,
    });

    expect(code).toBe(0);
    expect(report.clean).toBe(true);
    expect(report.render?.pass, report.render?.detail).toBe(true);
  });

  it("fails --render-cmd when two renders produce different frame bytes", () => {
    const cmd = `node -e "const f=require('fs');f.mkdirSync('frames',{recursive:true});const s=f.existsSync('run')?'2':'1';f.writeFileSync('run',s);for(let i=0;i<661;i++)f.writeFileSync('frames/frame-'+String(i).padStart(5,'0')+'.png',i===0?s:String(i))"`;
    const { code, report } = runScorer({
      includeHelix: true,
      teleportBall: false,
      lingerTile: false,
      renderCmd: cmd,
    });

    expect(code).toBe(1);
    expect(report.clean).toBe(false);
    expect(report.render?.pass).toBe(false);
  });
});
