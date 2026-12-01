// usage: node measure/score-showcase.mjs <arm folder> <page path> [--render-cmd "<cmd>"]
// Steps the page on virtual time at 60 fps (0..22000 ms) and verifies continuity and all 6 acts.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { launch, VIRTUAL_TIME } from "../dist/tools/page.js";
import { serve } from "../dist/tools/serve.js";

const DURATION_MS = 22000;
const FPS = 60;
const JUMP_LIMIT = 40;
const RENDER_FRAMES = 661;

function parseArgs(argv) {
  let armDir;
  let pagePath;
  let renderCmd;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--render-cmd") {
      renderCmd = argv[++i];
      if (!renderCmd) throw new Error("--render-cmd requires a command string");
    } else if (arg?.startsWith("-")) {
      throw new Error(`unknown option: ${arg}`);
    } else if (armDir === undefined) {
      armDir = arg;
    } else if (pagePath === undefined) {
      pagePath = arg;
    } else {
      throw new Error(`unexpected argument: ${arg}`);
    }
  }
  if (!armDir || !pagePath) {
    throw new Error(
      'usage: node measure/score-showcase.mjs <armDir> <pagePath> [--render-cmd "<cmd>"]',
    );
  }
  return { armDir, pagePath, renderCmd };
}

function exitStart(name) {
  if (name === "ball") return 17200;
  if (name.startsWith("tile-") || name.startsWith("helix-") || name === "paddle") return 18000;
  if (name.startsWith("letter-")) return 19400;
  if (name === "ink" || name === "pen") return 5100;
  return Number.POSITIVE_INFINITY;
}

function tileIndices() {
  const all = [];
  for (let i = 0; i < 24; i += 1) all.push(i);
  return all;
}

const ALL_TILES = tileIndices();
const BAR_TILES = [3, 11, 19];
const RING_TILES = ALL_TILES.filter((i) => !BAR_TILES.includes(i));

function readPageFramesScript() {
  return async ({ durationMs, fps }) => {
    const readFrame = (t) => {
      const seen = {};
      let ink = null;
      for (const el of document.querySelectorAll("[data-part]")) {
        const key = el.getAttribute("data-part");
        if (!key) continue;
        const box = el.getBoundingClientRect();
        const selfStyle = getComputedStyle(el);
        let shown = box.width > 0 && box.height > 0;
        for (let node = el; shown && node; node = node.parentElement) {
          const s = getComputedStyle(node);
          if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.05) {
            shown = false;
          }
        }
        const entry = {
          x: box.x + box.width / 2,
          y: box.y + box.height / 2,
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
          width: box.width,
          height: box.height,
          opacity: Number(selfStyle.opacity),
          shown,
        };
        if (shown) seen[key] = entry;
        if (key === "ink") {
          const rawDraw = el.style.getPropertyValue("--draw").trim();
          ink = {
            dashOffset: Number.parseFloat(selfStyle.strokeDashoffset),
            dashArray: Number.parseFloat(selfStyle.strokeDasharray),
            draw: rawDraw === "" ? null : Number.parseFloat(rawDraw),
          };
        }
      }
      return { t, seen, ink };
    };
    const frames = [];
    const total = Math.round((durationMs * fps) / 1000);
    for (let i = 0; i <= total; i += 1) {
      const t = (i * 1000) / fps;
      window.__gerakTime(t, true);
      await Promise.resolve();
      frames.push(readFrame(t));
    }
    return frames;
  };
}

function frameAt(frames, ms) {
  const index = Math.round((ms * FPS) / 1000);
  return frames[index];
}

function normalizeDeg(deg) {
  let d = deg;
  while (d <= -180) d += 360;
  while (d > 180) d -= 360;
  return d;
}

function inkRemaining(ink) {
  if (!ink) return null;
  if (Number.isFinite(ink.dashOffset) && Number.isFinite(ink.dashArray) && ink.dashArray > 0) {
    return ink.dashOffset / ink.dashArray;
  }
  if (ink.draw !== null && Number.isFinite(ink.draw)) return 1 - ink.draw;
  return null;
}

function evaluateCheckpoints(frames) {
  const checkpoints = [];

  // 1. title-corner at 3200 ms
  {
    const f = frameAt(frames, 3200);
    const letters = [];
    for (let i = 0; i < 8; i += 1) letters.push(f?.seen[`letter-${i}`]);
    const missing = letters.filter((l) => !l).length;
    const xs = letters.map((l) => l?.x ?? 0);
    const ys = letters.map((l) => l?.y ?? 0);
    const monotonic = xs.every((x, i) => i === 0 || x > xs[i - 1]);
    const inCorner = letters.every((l) => l && l.x < 420 && l.y < 140);
    const pass = missing === 0 && monotonic && inCorner;
    checkpoints.push({
      name: "title-corner",
      pass,
      detail: pass
        ? `all 8 letters in corner (${Math.round(xs[0])}..${Math.round(xs[7])}, maxY=${Math.round(Math.max(...ys))})`
        : `missing=${missing} monotonic=${monotonic} inCorner=${inCorner}`,
    });
  }

  // 2. ink-draw
  {
    const f3000 = frameAt(frames, 3000);
    const f3100 = frameAt(frames, 3100);
    const f4000 = frameAt(frames, 4000);
    const f5000 = frameAt(frames, 5000);
    const remStart = inkRemaining(f3000?.ink);
    const remEnd = inkRemaining(f5000?.ink);
    const p3100 = f3100?.seen.pen;
    const p4000 = f4000?.seen.pen;
    const p5000 = f5000?.seen.pen;
    const d3100 = p3100 ? Math.hypot(p3100.x - 140, p3100.y - 520) : Infinity;
    const d4000 = p4000 ? Math.hypot(p4000.x - 640, p4000.y - 370) : Infinity;
    const d5000 = p5000 ? Math.hypot(p5000.x - 1140, p5000.y - 220) : Infinity;
    const pass =
      remStart !== null &&
      remStart >= 0.85 &&
      remEnd !== null &&
      remEnd <= 0.15 &&
      d3100 <= 100 &&
      d4000 <= 100 &&
      d5000 <= 40;
    checkpoints.push({
      name: "ink-draw",
      pass,
      detail: `remStart=${remStart?.toFixed(2)} remEnd=${remEnd?.toFixed(2)} penOff=[${Math.round(d3100)},${Math.round(d4000)},${Math.round(d5000)}]`,
    });
  }

  // 3. tiles-grid-and-wave
  {
    const f6500 = frameAt(frames, 6500);
    const inGrid = ALL_TILES.filter((i) => {
      const tile = f6500?.seen[`tile-${i}`];
      return tile && tile.x >= 380 && tile.x <= 900 && tile.y >= 200 && tile.y <= 560;
    }).length;
    const startIdx = Math.round((6800 * FPS) / 1000);
    const endIdx = Math.round((8200 * FPS) / 1000);
    let displaced = 0;
    for (const i of ALL_TILES) {
      let minX = Infinity;
      let maxX = -Infinity;
      for (let k = startIdx; k <= endIdx; k += 1) {
        const tile = frames[k]?.seen[`tile-${i}`];
        if (!tile) continue;
        if (tile.x < minX) minX = tile.x;
        if (tile.x > maxX) maxX = tile.x;
      }
      if (maxX - minX >= 6) displaced += 1;
    }
    const pass = inGrid === 24 && displaced >= 12;
    checkpoints.push({
      name: "tiles-grid-and-wave",
      pass,
      detail: `inGridAt6500=${inGrid}/24 waveDisplaced=${displaced}/24`,
    });
  }

  // 4. ring-turning
  {
    const f12500 = frameAt(frames, 12500);
    const f12800 = frameAt(frames, 12800);
    const f13500 = frameAt(frames, 13500);
    let maxRadErr = 0;
    let ringVisible = 0;
    for (const i of RING_TILES) {
      const tile = f12800?.seen[`tile-${i}`];
      if (!tile) continue;
      ringVisible += 1;
      maxRadErr = Math.max(maxRadErr, Math.abs(Math.hypot(tile.x - 440, tile.y - 380) - 170));
    }
    const deltas = [];
    for (const i of RING_TILES) {
      const a = f12500?.seen[`tile-${i}`];
      const b = f13500?.seen[`tile-${i}`];
      if (!a || !b) continue;
      const degA = (Math.atan2(a.y - 380, a.x - 440) * 180) / Math.PI;
      const degB = (Math.atan2(b.y - 380, b.x - 440) * 180) / Math.PI;
      deltas.push(normalizeDeg(degB - degA));
    }
    const meanDeg = deltas.length > 0 ? deltas.reduce((sum, d) => sum + d, 0) / deltas.length : NaN;
    const pass =
      ringVisible === 21 &&
      maxRadErr <= 28 &&
      deltas.length === 21 &&
      meanDeg >= 35 &&
      meanDeg <= 85;
    checkpoints.push({
      name: "ring-turning",
      pass,
      detail: `ringVisible=${ringVisible}/21 maxRadErr=${Math.round(maxRadErr)}px meanAdvance=${meanDeg.toFixed(1)}deg`,
    });
  }

  // 5. three-bars at 13500 ms
  {
    const f13500 = frameAt(frames, 13500);
    const expectedX = [240, 440, 640];
    const bars = BAR_TILES.map((idx, pos) => {
      const tile = f13500?.seen[`tile-${idx}`];
      return {
        idx,
        tile,
        dx: tile ? Math.abs(tile.x - expectedX[pos]) : Infinity,
      };
    });
    const placed = bars.every((b) => b.tile && b.dx <= 40 && b.tile.y > 420);
    const heights = bars.map((b) => b.tile?.height ?? 0).sort((a, b) => a - b);
    const distinct =
      heights.length === 3 && heights[1] - heights[0] >= 15 && heights[2] - heights[1] >= 15;
    const pass = placed && distinct;
    checkpoints.push({
      name: "three-bars",
      pass,
      detail: `placed=${placed} heights=[${heights.map((h) => Math.round(h)).join(",")}]`,
    });
  }

  // 6. helix at 12500 ms
  {
    const f12500 = frameAt(frames, 12500);
    const beads = [];
    for (let i = 0; i < 8; i += 1) beads.push(f12500?.seen[`helix-${i}`]);
    const count = beads.filter(Boolean).length;
    const aroundAxis = beads.every((b) => b && Math.abs(b.x - 980) <= 140);
    const ys = beads.map((b) => b?.y ?? 0);
    const ySpan = count === 8 ? Math.max(...ys) - Math.min(...ys) : 0;
    const widths = beads.map((b) => b?.width ?? 0);
    const opacities = beads.map((b) => b?.opacity ?? 0);
    const widthSpan = count === 8 ? Math.max(...widths) - Math.min(...widths) : 0;
    const opacitySpan = count === 8 ? Math.max(...opacities) - Math.min(...opacities) : 0;
    const depth = widthSpan >= 3 || opacitySpan >= 0.15;
    const pass = count === 8 && aroundAxis && ySpan >= 120 && depth;
    checkpoints.push({
      name: "helix",
      pass,
      detail: `visible=${count}/8 aroundAxis=${aroundAxis} ySpan=${Math.round(ySpan)}px widthSpan=${widthSpan.toFixed(1)} opacitySpan=${opacitySpan.toFixed(2)}`,
    });
  }

  // 7. ball-and-carry
  {
    let minBallX = Infinity;
    let maxBallX = -Infinity;
    const bStart = Math.round((14000 * FPS) / 1000);
    const bEnd = Math.round((16000 * FPS) / 1000);
    for (let k = bStart; k <= bEnd; k += 1) {
      const ball = frames[k]?.seen.ball;
      if (!ball) continue;
      if (ball.x < minBallX) minBallX = ball.x;
      if (ball.x > maxBallX) maxBallX = ball.x;
    }
    const cStart = Math.round((16500 * FPS) / 1000);
    const cEnd = Math.round((17100 * FPS) / 1000);
    let carrySamples = 0;
    let maxCarryErr = 0;
    let minPaddleX = Infinity;
    let maxPaddleX = -Infinity;
    let minPaddleY = Infinity;
    let maxPaddleY = -Infinity;
    for (let k = cStart; k <= cEnd; k += 1) {
      const ball = frames[k]?.seen.ball;
      const paddle = frames[k]?.seen.paddle;
      if (!ball || !paddle) {
        maxCarryErr = Infinity;
        continue;
      }
      carrySamples += 1;
      maxCarryErr = Math.max(maxCarryErr, Math.hypot(ball.x - paddle.x, ball.y - (paddle.y - 24)));
      if (paddle.x < minPaddleX) minPaddleX = paddle.x;
      if (paddle.x > maxPaddleX) maxPaddleX = paddle.x;
      if (paddle.y < minPaddleY) minPaddleY = paddle.y;
      if (paddle.y > maxPaddleY) maxPaddleY = paddle.y;
    }
    const paddleTravel = Math.hypot(maxPaddleX - minPaddleX, maxPaddleY - minPaddleY);
    const pass =
      minBallX < 260 &&
      maxBallX > 620 &&
      carrySamples === cEnd - cStart + 1 &&
      maxCarryErr <= 15 &&
      paddleTravel >= 40;
    checkpoints.push({
      name: "ball-and-carry",
      pass,
      detail: `ballX=[${Math.round(minBallX)}..${Math.round(maxBallX)}] carryErr=${Number.isFinite(maxCarryErr) ? maxCarryErr.toFixed(1) : "missing"}px paddleTravel=${Math.round(paddleTravel)}px`,
    });
  }

  // 8. finale-logo at 21800 ms
  {
    const f21800 = frameAt(frames, 21800);
    let logosOk = 0;
    for (let i = 0; i < 6; i += 1) {
      const logo = f21800?.seen[`logo-${i}`];
      if (logo && Math.hypot(logo.x - 640, logo.y - 360) <= 140) logosOk += 1;
    }
    const leftovers = Object.entries(f21800?.seen ?? {})
      .filter(([key, box]) => {
        if (key.startsWith("logo-")) return false;
        return box.right > 0 && box.left < 1280 && box.bottom > 0 && box.top < 720;
      })
      .map(([key]) => key);
    const pass = logosOk === 6 && leftovers.length === 0;
    checkpoints.push({
      name: "finale-logo",
      pass,
      detail: `logos=${logosOk}/6 leftovers=[${leftovers.join(",")}]`,
    });
  }

  return checkpoints;
}

function findJumps(frames) {
  const found = [];
  for (let i = 1; i < frames.length; i += 1) {
    const before = frames[i - 1];
    const after = frames[i];
    if (!before || !after) continue;
    for (const [name, now] of Object.entries(after.seen)) {
      if (after.t >= exitStart(name)) continue;
      const was = before.seen[name];
      if (!was) continue;
      const px = Math.hypot(now.x - was.x, now.y - was.y);
      if (px > JUMP_LIMIT) {
        found.push({ name, px: Math.round(px), at: Math.round(after.t) });
      }
    }
  }
  return found;
}

function renderHashes(armDir, renderCmd) {
  const framesDir = join(armDir, "frames");
  const expected = Array.from(
    { length: RENDER_FRAMES },
    (_, i) => `frame-${String(i).padStart(5, "0")}.png`,
  );
  const runOnce = () => {
    rmSync(framesDir, { recursive: true, force: true });
    const run = spawnSync(renderCmd, { cwd: armDir, shell: true, encoding: "utf8" });
    if (run.status !== 0) {
      return { error: `render command failed (${run.status}): ${run.stderr || run.stdout}` };
    }
    if (!existsSync(framesDir)) {
      return { error: "frames/ directory was not created" };
    }
    const files = readdirSync(framesDir).sort();
    if (files.length !== RENDER_FRAMES || expected.some((name, idx) => files[idx] !== name)) {
      return {
        error: `expected ${RENDER_FRAMES} frames (${expected[0]}..${expected[RENDER_FRAMES - 1]}), got ${files.length}`,
      };
    }
    const hashes = new Map();
    for (const file of files) {
      hashes.set(
        file,
        createHash("sha256")
          .update(readFileSync(join(framesDir, file)))
          .digest("hex"),
      );
    }
    return { hashes };
  };
  const first = runOnce();
  if (first.error) return { pass: false, detail: first.error };
  const second = runOnce();
  if (second.error) return { pass: false, detail: `second render: ${second.error}` };
  const mismatches = expected.filter((file) => first.hashes.get(file) !== second.hashes.get(file));
  if (mismatches.length > 0) {
    return {
      pass: false,
      detail: `${mismatches.length} frames differed between renders (first: ${mismatches[0]})`,
    };
  }
  return { pass: true, detail: `${RENDER_FRAMES} frames matched byte-for-byte across two renders` };
}

async function main() {
  const { armDir, pagePath, renderCmd } = parseArgs(process.argv.slice(2));
  const served = await serve(armDir);
  let browser;
  try {
    browser = await launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    await page.addInitScript(VIRTUAL_TIME);
    const url = new URL(pagePath, served.url).href;
    await page.goto(url, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const frames = await page.evaluate(readPageFramesScript(), {
      durationMs: DURATION_MS,
      fps: FPS,
    });
    await page.waitForTimeout(20);
    await page.close();

    const foundJumps = findJumps(frames);
    const checkpoints = evaluateCheckpoints(frames);
    const render = renderCmd ? renderHashes(armDir, renderCmd) : null;
    const clean =
      pageErrors.length === 0 &&
      foundJumps.length === 0 &&
      checkpoints.every((c) => c.pass) &&
      (render === null || render.pass);

    console.log(
      JSON.stringify({
        clean,
        frames: frames.length,
        pageErrors,
        jumps: foundJumps.length,
        worstJumps: [...foundJumps].sort((a, b) => b.px - a.px).slice(0, 12),
        checkpoints,
        render,
      }),
    );
    if (!clean) process.exitCode = 1;
  } finally {
    await browser?.close();
    await served.close();
  }
}

main().catch((error) => {
  console.error(String(error?.stack ?? error));
  process.exitCode = 1;
});
