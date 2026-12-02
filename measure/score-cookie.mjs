// usage: node measure/score-cookie.mjs <arm folder> <page path>
// Steps the Warm Batch cookie page on virtual time at 60 fps and grades all 12 checkpoints, jumps and determinism.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, VIRTUAL_TIME } from "../dist/tools/page.js";
import { serve } from "../dist/tools/serve.js";

const FPS = 60;
const FRAME_MS = 1000 / FPS;
const VIEWPORT = { width: 1280, height: 720 };
const JUMP_LIMIT = 40;
const YAW_JUMP_LIMIT = 4;
const STATIC_NAMES = ["jar", "lid", "cookie-0", "cookie-1", "cookie-2", "cookie-3"];

function parseArgs(argv) {
  let armDir;
  let pagePath;
  for (const arg of argv) {
    if (arg?.startsWith("-")) throw new Error(`unknown option: ${arg}`);
    if (armDir === undefined) armDir = arg;
    else if (pagePath === undefined) pagePath = arg;
    else throw new Error(`unexpected argument: ${arg}`);
  }
  if (!armDir || !pagePath) {
    throw new Error("usage: node measure/score-cookie.mjs <arm folder> <page path>");
  }
  return { armDir, pagePath };
}

function normalizeDeg(deg) {
  let d = deg;
  while (d <= -180) d += 360;
  while (d > 180) d -= 360;
  return d;
}

function normalizeRad(rad) {
  let r = rad;
  while (r <= -Math.PI) r += Math.PI * 2;
  while (r > Math.PI) r -= Math.PI * 2;
  return r;
}

/** Parses CSS `matrix3d(...)` and returns `{ rotateY, rotateX }` in degrees.
 * Perspective on the parent or inline `perspective(...)` leaves the upper-left 3x3 unchanged. */
export function parseNoteTilt(transform) {
  if (!transform || transform === "none") return { rotateY: 0, rotateX: 0 };
  const match = transform.match(/^matrix3d\(([^)]+)\)$/);
  if (!match) return null;
  const m = match[1].split(",").map((s) => Number.parseFloat(s.trim()));
  if (m.length !== 16 || m.some((n) => !Number.isFinite(n))) return null;
  const rotateY = (Math.atan2(-m[2], m[0]) * 180) / Math.PI;
  const rotateX = (Math.atan2(-m[9], m[5]) * 180) / Math.PI;
  return { rotateY, rotateX };
}

function matPos(m) {
  return [m[12], m[13], m[14]];
}

function matScale(m) {
  const sx = Math.hypot(m[0], m[1], m[2]);
  const sy = Math.hypot(m[4], m[5], m[6]);
  const sz = Math.hypot(m[8], m[9], m[10]);
  return (sx + sy + sz) / 3;
}

function matYawDeg(m) {
  return (Math.atan2(m[8], m[10]) * 180) / Math.PI;
}

function matLocalYWorldZ(m) {
  const len = Math.hypot(m[4], m[5], m[6]);
  return len > 0 ? m[6] / len : 0;
}

function matLocalXAngleRad(m) {
  return Math.atan2(m[1], m[0]);
}

function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Transforms world point `p` into the local space of an affine 4x4 column-major matrix `m`. */
function worldToLocal(m, p) {
  const dx = p[0] - m[12];
  const dy = p[1] - m[13];
  const dz = p[2] - m[14];
  const a00 = m[0],
    a01 = m[4],
    a02 = m[8];
  const a10 = m[1],
    a11 = m[5],
    a12 = m[9];
  const a20 = m[2],
    a21 = m[6],
    a22 = m[10];
  const det =
    a00 * (a11 * a22 - a12 * a21) - a01 * (a10 * a22 - a12 * a20) + a02 * (a10 * a21 - a11 * a20);
  if (Math.abs(det) < 1e-12) return [NaN, NaN, NaN];
  const invDet = 1 / det;
  const x =
    ((a11 * a22 - a12 * a21) * dx + (a02 * a21 - a01 * a22) * dy + (a01 * a12 - a02 * a11) * dz) *
    invDet;
  const y =
    ((a12 * a20 - a10 * a22) * dx + (a00 * a22 - a02 * a20) * dy + (a02 * a10 - a00 * a12) * dz) *
    invDet;
  const z =
    ((a10 * a21 - a11 * a20) * dx + (a01 * a20 - a00 * a21) * dy + (a00 * a11 - a01 * a10) * dz) *
    invDet;
  return [x, y, z];
}

function projectPoint(vp, p) {
  const x = p[0],
    y = p[1],
    z = p[2];
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
  const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  if (Math.abs(cw) < 1e-9) return [NaN, NaN];
  return [((cx / cw) * 0.5 + 0.5) * VIEWPORT.width, (0.5 - (cy / cw) * 0.5) * VIEWPORT.height];
}

function mulMat4(a, b) {
  const out = new Array(16);
  for (let col = 0; col < 4; col += 1) {
    const c4 = col * 4;
    for (let row = 0; row < 4; row += 1) {
      out[c4 + row] =
        a[row] * b[c4] + a[row + 4] * b[c4 + 1] + a[row + 8] * b[c4 + 2] + a[row + 12] * b[c4 + 3];
    }
  }
  return out;
}

const INSTALL_READER = `(() => {
  function isHidden(obj) {
    for (let p = obj; p; p = p.parent) {
      if (p.visible === false) return true;
    }
    let hasMaterial = false;
    let anyOpaque = false;
    const visit = (node) => {
      if (node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const mat of mats) {
          if (!mat) continue;
          hasMaterial = true;
          const opacity = typeof mat.opacity === "number" ? mat.opacity : 1;
          if (opacity >= 0.05) anyOpaque = true;
        }
      }
      if (node.children) {
        for (const child of node.children) visit(child);
      }
    };
    visit(obj);
    return hasMaterial && !anyOpaque;
  }

  function readFrame(t) {
    const api = window.cookie;
    const { scene, camera } = api;
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const named = {};
    for (const name of ${JSON.stringify(STATIC_NAMES)}) {
      const obj = scene.getObjectByName(name);
      named[name] = obj
        ? { hidden: isHidden(obj), matrix: Array.from(obj.matrixWorld.elements) }
        : null;
    }
    const jarCookies = [];
    const crumbs = [];
    scene.traverse((obj) => {
      if (obj.name === "jar-cookie") {
        jarCookies.push({
          uuid: obj.uuid,
          flavour: obj.userData?.flavour,
          slot: obj.userData?.slot,
          hidden: isHidden(obj),
          matrix: Array.from(obj.matrixWorld.elements),
        });
      } else if (obj.name === "crumb") {
        crumbs.push({
          uuid: obj.uuid,
          hidden: isHidden(obj),
          matrix: Array.from(obj.matrixWorld.elements),
        });
      }
    });
    const textOf = (part) => {
      const el = document.querySelector('[data-part="' + part + '"]');
      return el ? (el.textContent ?? "").trim() : "";
    };
    const noteEl = document.querySelector('[data-part="note"]');
    return {
      t,
      proj: Array.from(camera.projectionMatrix.elements),
      view: Array.from(camera.matrixWorldInverse.elements),
      named,
      jarCookies,
      crumbs,
      dom: {
        counter: textOf("counter"),
        title: textOf("title"),
        tally: textOf("tally"),
      },
      noteTransform: noteEl ? getComputedStyle(noteEl).transform : "",
    };
  }

  window.__cookieReadFrame = readFrame;
  window.__cookieStepFrames = (startFrame, count, frameMs) => {
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const t = (startFrame + i) * frameMs;
      window.__gerakTime(t, true);
      out.push(readFrame(t));
    }
    return out;
  };
  window.__cookieScrollFrames = async (startFrame, fromY, toY, stepPx, frameMs) => {
    const out = [];
    const steps = Math.round((toY - fromY) / stepPx);
    const el = document.scrollingElement;
    const scrollToY = async (y) => {
      if (!el) return;
      const before = el.scrollTop;
      el.scrollTo({ top: y, behavior: "instant" });
      if (el.scrollTop === before) return;
      // A real frame runs the browser's scroll steps, so the scroll event lands before the next virtual frame.
      await new Promise((resolve) => window.__nativeRaf(() => resolve()));
    };
    for (let i = 1; i <= steps; i += 1) {
      const y = i === steps ? toY : fromY + i * stepPx;
      await scrollToY(y);
      const t = (startFrame + i - 1) * frameMs;
      window.__gerakTime(t, true);
      out.push(readFrame(t));
    }
    return out;
  };
})();`;

async function waitForCookie(page, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ready = await page.evaluate(() => {
      if (window.cookie?.scene && window.cookie?.camera) return true;
      window.__gerakTime(0, true);
      return Boolean(window.cookie?.scene && window.cookie?.camera);
    });
    if (ready) return;
    await page.waitForTimeout(16);
  }
  throw new Error("timed out waiting for window.cookie");
}

async function buttonCentre(page, part) {
  const box = await page.evaluate((p) => {
    const el = document.querySelector(`[data-part="${p}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, part);
  if (!box) throw new Error(`missing [data-part="${part}"]`);
  return box;
}

async function runScenario(browser, url) {
  const page = await browser.newPage({ viewport: VIEWPORT });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  try {
    await page.addInitScript(() => {
      window.__nativeRaf = window.requestAnimationFrame.bind(window);
    });
    await page.addInitScript(VIRTUAL_TIME);
    await page.addInitScript(INSTALL_READER);
    await page.goto(url, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await waitForCookie(page);

    const frames = [];
    let frameIndex = 0;

    const stepFrames = async (count) => {
      const batch = await page.evaluate(
        ({ start, n, ms }) => window.__cookieStepFrames(start, n, ms),
        { start: frameIndex, n: count, ms: FRAME_MS },
      );
      frames.push(...batch);
      frameIndex += count;
    };

    const stepMs = async (ms) => {
      await stepFrames(Math.round((ms * FPS) / 1000));
    };

    const scrollFrames = async (fromY, toY, stepPx) => {
      const batch = await page.evaluate(
        ({ start, from, to, step, ms }) => window.__cookieScrollFrames(start, from, to, step, ms),
        { start: frameIndex, from: fromY, to: toY, step: stepPx, ms: FRAME_MS },
      );
      frames.push(...batch);
      frameIndex += batch.length;
    };

    const clickPart = async (part) => {
      const centre = await buttonCentre(page, part);
      await page.mouse.click(centre.x, centre.y);
      return centre;
    };

    const marks = {};
    const buttons = {};

    // Frame 0 at t = 0
    await stepFrames(1);

    // 1. Step 1000 ms (hero-rest)
    await stepMs(1000);
    marks.heroRest = frames.length - 1;

    // 2. Pointer tilt
    marks.pointerStart = frames.length - 1;
    await page.mouse.move(1279, 360);
    await stepMs(1000);
    marks.pointerRight = frames.length - 1;
    await page.mouse.move(0, 360);
    await stepMs(1000);
    marks.pointerLeft = frames.length - 1;
    await page.mouse.move(640, 360);
    await stepMs(800);
    marks.pointerEnd = frames.length - 1;

    // 3. Scroll 0 -> 720 in 6 px steps, then 500 ms (hero-open)
    await scrollFrames(0, 720, 6);
    await stepMs(500);
    marks.heroOpen = frames.length - 1;

    // 4. Scroll 720 -> 1500 in 6 px steps, then 500 ms (hand-off)
    await scrollFrames(720, 1500, 6);
    await stepMs(500);
    marks.handOff = frames.length - 1;

    // 5. Scroll 1500 -> 2100 in 6 px steps, then 1200 ms (roll)
    await scrollFrames(1500, 2100, 6);
    await stepMs(1200);
    marks.rollEnd = frames.length - 1;

    // 6. Click dot-3, step 150 ms, click dot-0, step 1500 ms (dot-retarget)
    await clickPart("dot-3");
    await stepMs(150);
    await clickPart("dot-0");
    await stepMs(1500);
    marks.dotRetarget = frames.length - 1;

    // 7. Mouse (1279, 0), step 1000 ms (note-tilt); mouse (640, 360), step 800 ms
    await page.mouse.move(1279, 0);
    await stepMs(1000);
    marks.noteTilt = frames.length - 1;
    await page.mouse.move(640, 360);
    await stepMs(800);

    // 8. Scroll 2100 -> 4320 in 6 px steps, then 1000 ms (builder)
    await scrollFrames(2100, 4320, 6);
    await stepMs(1000);
    marks.builder = frames.length - 1;

    // 9. Click add-0, add-1, add-2, add-0, add-3, add-1, 80 ms apart (5 frames), then 1500 ms (fill)
    marks.fillStart = frames.length;
    const addOrder = [0, 1, 2, 0, 3, 1];
    for (let i = 0; i < addOrder.length; i += 1) {
      const part = `add-${addOrder[i]}`;
      buttons[part] = await clickPart(part);
      if (i < addOrder.length - 1) {
        await stepFrames(5);
      } else {
        await stepFrames(1);
        marks.afterSixthAdd = frames.length - 1;
        await stepFrames(Math.round((1500 * FPS) / 1000) - 1);
      }
    }
    marks.fillEnd = frames.length - 1;

    // 10. Click remove-0, step 60 ms, click add-2, step 1500 ms (remove-shift)
    marks.removeClickTime = frames[frames.length - 1].t;
    marks.removeStart = frames.length;
    buttons["remove-0"] = await clickPart("remove-0");
    await stepMs(60);
    buttons["add-2"] = await clickPart("add-2");
    await stepMs(1500);
    marks.removeEnd = frames.length - 1;

    // 11. Click seal, step 3000 ms (seal-crumbs)
    marks.sealClickTime = frames[frames.length - 1].t;
    marks.sealStart = frames.length;
    await clickPart("seal");
    await stepMs(3000);
    marks.sealEnd = frames.length - 1;

    // 12. Click remove-3, step 1000 ms (unseal)
    marks.unsealClickTime = frames[frames.length - 1].t;
    marks.unsealStart = frames.length;
    await clickPart("remove-3");
    await stepMs(1000);
    marks.unsealEnd = frames.length - 1;

    await page.waitForTimeout(20);
    return { frames, marks, buttons, pageErrors };
  } finally {
    await page.close();
  }
}

function frameVp(frame) {
  return mulMat4(frame.proj, frame.view);
}

function visibleObjectsOf(frame) {
  const vp = frameVp(frame);
  const out = new Map();
  for (const name of STATIC_NAMES) {
    const entry = frame.named[name];
    if (entry && !entry.hidden) {
      const [x, y] = projectPoint(vp, matPos(entry.matrix));
      out.set(name, { name, x, y });
    }
  }
  for (const c of frame.jarCookies) {
    if (!c.hidden) {
      const [x, y] = projectPoint(vp, matPos(c.matrix));
      out.set(`jar-cookie:${c.uuid}`, { name: `jar-cookie(f${c.flavour},s${c.slot})`, x, y });
    }
  }
  for (const cr of frame.crumbs) {
    if (!cr.hidden) {
      const [x, y] = projectPoint(vp, matPos(cr.matrix));
      out.set(`crumb:${cr.uuid}`, { name: "crumb", x, y });
    }
  }
  return out;
}

function findStepJumps(steps, floor) {
  const jumps = [];
  if (steps.length < 2) return jumps;
  for (let i = 0; i < steps.length; i += 1) {
    const before = i > 0 ? steps[i - 1].value : 0;
    const after = i + 1 < steps.length ? steps[i + 1].value : 0;
    const value = steps[i].value;
    if (value > floor && value > 3 * Math.max(before, after)) {
      jumps.push({ ...steps[i], before, after });
    }
  }
  return jumps;
}

function findJumps(frames) {
  const found = [];
  const activeRuns = new Map();
  const flushRun = (run) => {
    for (const j of findStepJumps(run.steps, JUMP_LIMIT)) {
      found.push({
        name: j.name,
        px: Math.round(j.value),
        prev: [Math.round(j.before), Math.round(j.after)],
        at: j.at,
      });
    }
  };
  if (frames.length > 0) {
    for (const [id, obj] of visibleObjectsOf(frames[0])) {
      activeRuns.set(id, { last: obj, steps: [] });
    }
  }
  for (let i = 1; i < frames.length; i += 1) {
    const curr = visibleObjectsOf(frames[i]);
    for (const [id, run] of activeRuns) {
      if (!curr.has(id)) {
        flushRun(run);
        activeRuns.delete(id);
      }
    }
    for (const [id, now] of curr) {
      const run = activeRuns.get(id);
      if (run) {
        const px = Math.hypot(now.x - run.last.x, now.y - run.last.y);
        run.steps.push({ name: now.name, value: px, at: Math.round(frames[i].t) });
        run.last = now;
      } else {
        activeRuns.set(id, { last: now, steps: [] });
      }
    }
  }
  for (const run of activeRuns.values()) {
    flushRun(run);
  }
  return found;
}

function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}

function matsEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (round6(a[i]) !== round6(b[i])) return false;
  }
  return true;
}

function checkDeterminism(framesA, framesB) {
  if (framesA.length !== framesB.length) {
    return {
      pass: false,
      detail: `frame count differed (${framesA.length} vs ${framesB.length})`,
    };
  }
  for (let i = 0; i < framesA.length; i += 1) {
    const a = framesA[i];
    const b = framesB[i];
    if (
      a.dom.counter !== b.dom.counter ||
      a.dom.title !== b.dom.title ||
      a.dom.tally !== b.dom.tally
    ) {
      return {
        pass: false,
        detail: `DOM text differed at frame ${i} (t=${Math.round(a.t)}ms)`,
      };
    }
    for (const name of STATIC_NAMES) {
      const ea = a.named[name];
      const eb = b.named[name];
      if (Boolean(ea) !== Boolean(eb) || (ea && eb && !matsEqual(ea.matrix, eb.matrix))) {
        return {
          pass: false,
          detail: `${name} matrix differed at frame ${i} (t=${Math.round(a.t)}ms)`,
        };
      }
    }
    if (a.jarCookies.length !== b.jarCookies.length) {
      return {
        pass: false,
        detail: `jar-cookie count differed at frame ${i} (${a.jarCookies.length} vs ${b.jarCookies.length})`,
      };
    }
    for (let j = 0; j < a.jarCookies.length; j += 1) {
      if (!matsEqual(a.jarCookies[j].matrix, b.jarCookies[j].matrix)) {
        return {
          pass: false,
          detail: `jar-cookie[${j}] matrix differed at frame ${i} (t=${Math.round(a.t)}ms)`,
        };
      }
    }
    if (a.crumbs.length !== b.crumbs.length) {
      return {
        pass: false,
        detail: `crumb count differed at frame ${i} (${a.crumbs.length} vs ${b.crumbs.length})`,
      };
    }
    for (let j = 0; j < a.crumbs.length; j += 1) {
      if (!matsEqual(a.crumbs[j].matrix, b.crumbs[j].matrix)) {
        return {
          pass: false,
          detail: `crumb[${j}] matrix differed at frame ${i} (t=${Math.round(a.t)}ms)`,
        };
      }
    }
  }
  return { pass: true, detail: `all ${framesA.length} frames matched to 1e-6 across two runs` };
}

function evaluateCheckpoints(frames, marks, buttons) {
  const checkpoints = [];

  // 1. hero-rest
  {
    const f = frames[marks.heroRest];
    const lid = f.named.lid;
    const c0 = f.named["cookie-0"];
    const lidY = lid ? matPos(lid.matrix)[1] : NaN;
    const c0Dist = c0 ? dist3(matPos(c0.matrix), [0, 0.75, 0]) : Infinity;
    const pass = Math.abs(lidY - 1.98) <= 0.05 && c0Dist <= 0.1;
    checkpoints.push({
      name: "hero-rest",
      pass,
      detail: `lidY=${lidY.toFixed(3)} cookie0Off=${c0Dist.toFixed(3)}`,
    });
  }

  // 2. pointer-tilt
  {
    const yawRight = frames[marks.pointerRight].named.jar
      ? matYawDeg(frames[marks.pointerRight].named.jar.matrix)
      : NaN;
    const yawLeft = frames[marks.pointerLeft].named.jar
      ? matYawDeg(frames[marks.pointerLeft].named.jar.matrix)
      : NaN;
    const settleTargetTime = frames[marks.pointerRight].t + 600;
    let settleFrame = frames[marks.pointerLeft];
    for (let i = marks.pointerRight + 1; i <= marks.pointerLeft; i += 1) {
      if (frames[i].t >= settleTargetTime) {
        settleFrame = frames[i];
        break;
      }
    }
    const yawLeft600 = settleFrame.named.jar ? matYawDeg(settleFrame.named.jar.matrix) : NaN;
    const yawJumps = [];
    let yawSteps = [];
    for (let i = marks.pointerStart + 1; i <= marks.pointerEnd; i += 1) {
      const prevJar = frames[i - 1].named.jar;
      const currJar = frames[i].named.jar;
      if (!prevJar || !currJar) {
        yawJumps.push(...findStepJumps(yawSteps, YAW_JUMP_LIMIT));
        yawSteps = [];
        continue;
      }
      const value = Math.abs(normalizeDeg(matYawDeg(currJar.matrix) - matYawDeg(prevJar.matrix)));
      yawSteps.push({ value, at: Math.round(frames[i].t) });
    }
    yawJumps.push(...findStepJumps(yawSteps, YAW_JUMP_LIMIT));
    const pass =
      Math.abs(yawRight - 12) <= 1.5 &&
      Math.abs(yawLeft - -12) <= 1.5 &&
      Math.abs(yawLeft600 - -12) <= 1.5 &&
      yawJumps.length === 0;
    checkpoints.push({
      name: "pointer-tilt",
      pass,
      detail: `yawRight=${yawRight.toFixed(2)}deg yawLeft=${yawLeft.toFixed(2)}deg yawLeft600=${yawLeft600.toFixed(2)}deg yawJumps=${yawJumps.length}`,
    });
  }

  // 3. hero-open
  {
    const f = frames[marks.heroOpen];
    const lidY = f.named.lid ? matPos(f.named.lid.matrix)[1] : NaN;
    const c0 = f.named["cookie-0"];
    const c0Dist = c0 ? dist3(matPos(c0.matrix), [1.8, 0.8, 0]) : Infinity;
    const c0Scale = c0 ? matScale(c0.matrix) : NaN;
    const faceZ = c0 ? matLocalYWorldZ(c0.matrix) : NaN;
    const pass = lidY >= 2.8 && c0Dist <= 0.1 && Math.abs(c0Scale - 2.4) <= 0.1 && faceZ >= 0.9;
    checkpoints.push({
      name: "hero-open",
      pass,
      detail: `lidY=${lidY.toFixed(3)} cookie0Off=${c0Dist.toFixed(3)} scale=${c0Scale.toFixed(3)} faceZ=${faceZ.toFixed(3)}`,
    });
  }

  // 4. hand-off
  {
    const f = frames[marks.handOff];
    const jarX = f.named.jar ? matPos(f.named.jar.matrix)[0] : NaN;
    const counter = f.dom.counter;
    const pass = jarX <= -5.8 && counter === "01 / 04";
    checkpoints.push({
      name: "hand-off",
      pass,
      detail: `jarX=${jarX.toFixed(3)} counter="${counter}"`,
    });
  }

  // 5. roll
  {
    const fEnd = frames[marks.rollEnd];
    const c1X = fEnd.named["cookie-1"] ? matPos(fEnd.named["cookie-1"].matrix)[0] : NaN;
    const c0X = fEnd.named["cookie-0"] ? matPos(fEnd.named["cookie-0"].matrix)[0] : NaN;
    const counter = fEnd.dom.counter;
    let maxRollErr = 0;
    let prevRaw = null;
    let unwrapped = 0;
    for (let i = marks.heroOpen; i <= marks.rollEnd; i += 1) {
      const c0 = frames[i].named["cookie-0"];
      const c1 = frames[i].named["cookie-1"];
      if (!c0 || !c1) {
        maxRollErr = Infinity;
        continue;
      }
      const raw = matLocalXAngleRad(c1.matrix);
      if (prevRaw === null) {
        unwrapped = raw;
      } else {
        unwrapped += normalizeRad(raw - prevRaw);
      }
      prevRaw = raw;
      const a = (1.8 - matPos(c0.matrix)[0]) / 4.5;
      const err = Math.abs(unwrapped - 4.5 * a);
      if (err > maxRollErr) maxRollErr = err;
    }
    const pass =
      Math.abs(c1X - 1.8) <= 0.1 &&
      Math.abs(c0X - -2.7) <= 0.1 &&
      counter === "02 / 04" &&
      maxRollErr <= 0.15;
    checkpoints.push({
      name: "roll",
      pass,
      detail: `c1X=${c1X.toFixed(3)} c0X=${c0X.toFixed(3)} counter="${counter}" maxRollErr=${maxRollErr.toFixed(3)}rad`,
    });
  }

  // 6. dot-retarget
  {
    const f = frames[marks.dotRetarget];
    const c0X = f.named["cookie-0"] ? matPos(f.named["cookie-0"].matrix)[0] : NaN;
    const counter = f.dom.counter;
    const pass = Math.abs(c0X - 1.8) <= 0.1 && counter === "01 / 04";
    checkpoints.push({
      name: "dot-retarget",
      pass,
      detail: `c0X=${c0X.toFixed(3)} counter="${counter}"`,
    });
  }

  // 7. note-tilt
  {
    const f = frames[marks.noteTilt];
    const tilt = parseNoteTilt(f.noteTransform);
    const ry = tilt?.rotateY ?? NaN;
    const rx = tilt?.rotateX ?? NaN;
    const pass = tilt !== null && Math.abs(ry - 10) <= 1.5 && Math.abs(rx - 8) <= 1.5;
    checkpoints.push({
      name: "note-tilt",
      pass,
      detail: `rotateY=${ry.toFixed(2)}deg rotateX=${rx.toFixed(2)}deg`,
    });
  }

  // 8. builder
  {
    const f = frames[marks.builder];
    const jarX = f.named.jar ? matPos(f.named.jar.matrix)[0] : NaN;
    const lidY = f.named.lid ? matPos(f.named.lid.matrix)[1] : NaN;
    const allHidden = [0, 1, 2, 3].every((i) => {
      const c = f.named[`cookie-${i}`];
      return !c || c.hidden;
    });
    const pass = Math.abs(jarX - -1.6) <= 0.1 && allHidden && lidY >= 2.8;
    checkpoints.push({
      name: "builder",
      pass,
      detail: `jarX=${jarX.toFixed(3)} cookiesHidden=${allHidden} lidY=${lidY.toFixed(3)}`,
    });
  }

  // 9. fill
  {
    const tallyAfter6 = frames[marks.afterSixthAdd].dom.tally;
    const fEnd = frames[marks.fillEnd];
    const jarPos = fEnd.named.jar ? matPos(fEnd.named.jar.matrix) : [NaN, NaN, NaN];
    const visible = fEnd.jarCookies.filter((c) => !c.hidden);
    const bySlot = new Map(visible.map((c) => [c.slot, c]));
    const expectedFlavours = [0, 1, 2, 0, 3, 1];
    let maxSlotOff = 0;
    let flavoursOk = visible.length === 6;
    for (let s = 0; s < 6; s += 1) {
      const c = bySlot.get(s);
      if (!c) {
        flavoursOk = false;
        maxSlotOff = Infinity;
        continue;
      }
      if (c.flavour !== expectedFlavours[s]) flavoursOk = false;
      const target = [jarPos[0], jarPos[1] + 0.24 + 0.24 * s, jarPos[2]];
      const off = dist3(matPos(c.matrix), target);
      if (off > maxSlotOff) maxSlotOff = off;
    }

    const firstSeenPx = new Map();
    const maxFlightY = new Map();
    for (let i = marks.fillStart; i <= marks.fillEnd; i += 1) {
      const vp = frameVp(frames[i]);
      for (const c of frames[i].jarCookies) {
        if (c.hidden) continue;
        const pos = matPos(c.matrix);
        if (!firstSeenPx.has(c.uuid)) {
          const [sx, sy] = projectPoint(vp, pos);
          const btn = buttons[`add-${c.flavour}`];
          const off = btn ? Math.hypot(sx - btn.x, sy - btn.y) : Infinity;
          firstSeenPx.set(c.uuid, off);
        }
        const prevY = maxFlightY.get(c.uuid) ?? -Infinity;
        if (pos[1] > prevY) maxFlightY.set(c.uuid, pos[1]);
      }
    }
    const worstStartPx =
      visible.length === 6
        ? Math.max(...visible.map((c) => firstSeenPx.get(c.uuid) ?? Infinity))
        : Infinity;
    const minApexY =
      visible.length === 6
        ? Math.min(...visible.map((c) => maxFlightY.get(c.uuid) ?? -Infinity))
        : -Infinity;

    const pass =
      tallyAfter6 === "Your Jar (6)" &&
      visible.length === 6 &&
      flavoursOk &&
      maxSlotOff <= 0.05 &&
      worstStartPx <= 40 &&
      minApexY >= 2.34;
    checkpoints.push({
      name: "fill",
      pass,
      detail: `tally6="${tallyAfter6}" count=${visible.length} flavoursOk=${flavoursOk} maxSlotOff=${maxSlotOff.toFixed(3)} worstStartPx=${Math.round(worstStartPx)} minApexY=${minApexY.toFixed(3)}`,
    });
  }

  // 10. remove-shift
  {
    const beforeRemove = frames[marks.fillEnd].jarCookies.find((c) => !c.hidden && c.slot === 3);
    const removedUuid = beforeRemove?.uuid ?? null;
    const firstAfterClick = removedUuid
      ? frames[marks.removeStart]?.jarCookies.find((x) => x.uuid === removedUuid)
      : null;
    const visibleAfterClick = Boolean(firstAfterClick && !firstAfterClick.hidden);
    let sawSlotMinus1 = false;
    let lastVisiblePxOff = Infinity;
    let lastVisibleTime = Infinity;
    let startPxOff = NaN;
    if (beforeRemove && buttons["remove-0"]) {
      const [sx, sy] = projectPoint(frameVp(frames[marks.fillEnd]), matPos(beforeRemove.matrix));
      startPxOff = Math.hypot(sx - buttons["remove-0"].x, sy - buttons["remove-0"].y);
    }
    if (removedUuid) {
      for (let i = marks.removeStart; i <= marks.removeEnd; i += 1) {
        const c = frames[i].jarCookies.find((x) => x.uuid === removedUuid);
        if (c && c.slot === -1) sawSlotMinus1 = true;
        if (c && !c.hidden) {
          const vp = frameVp(frames[i]);
          const [sx, sy] = projectPoint(vp, matPos(c.matrix));
          const btn = buttons["remove-0"];
          lastVisiblePxOff = btn ? Math.hypot(sx - btn.x, sy - btn.y) : Infinity;
          lastVisibleTime = frames[i].t;
        }
      }
    }
    const goneByMs =
      removedUuid && lastVisibleTime < Infinity
        ? lastVisibleTime - marks.removeClickTime
        : Infinity;

    const fEnd = frames[marks.removeEnd];
    const jarPos = fEnd.named.jar ? matPos(fEnd.named.jar.matrix) : [NaN, NaN, NaN];
    const visible = fEnd.jarCookies.filter((c) => !c.hidden);
    const bySlot = new Map(visible.map((c) => [c.slot, c]));
    const expectedFlavours = [0, 1, 2, 3, 1, 2];
    let maxSlotOff = 0;
    let flavoursOk = visible.length === 6;
    for (let s = 0; s < 6; s += 1) {
      const c = bySlot.get(s);
      if (!c) {
        flavoursOk = false;
        maxSlotOff = Infinity;
        continue;
      }
      if (c.flavour !== expectedFlavours[s]) flavoursOk = false;
      const target = [jarPos[0], jarPos[1] + 0.24 + 0.24 * s, jarPos[2]];
      const off = dist3(matPos(c.matrix), target);
      if (off > maxSlotOff) maxSlotOff = off;
    }
    const tally = fEnd.dom.tally;
    const pass =
      Boolean(removedUuid) &&
      sawSlotMinus1 &&
      visibleAfterClick &&
      lastVisiblePxOff < startPxOff &&
      goneByMs <= 700 &&
      visible.length === 6 &&
      flavoursOk &&
      maxSlotOff <= 0.05 &&
      tally === "Your Jar (6)";
    checkpoints.push({
      name: "remove-shift",
      pass,
      detail: `slotMinus1=${sawSlotMinus1} visibleAfterClick=${visibleAfterClick} startPxOff=${Math.round(startPxOff)} lastPxOff=${Math.round(lastVisiblePxOff)} goneBy=${Math.round(goneByMs)}ms flavoursOk=${flavoursOk} maxSlotOff=${maxSlotOff.toFixed(3)} tally="${tally}"`,
    });
  }

  // 11. seal-crumbs
  {
    const targetTime = marks.sealClickTime + 700;
    let shutFrame = frames[marks.sealEnd];
    for (let i = marks.sealStart; i <= marks.sealEnd; i += 1) {
      if (frames[i].t >= targetTime) {
        shutFrame = frames[i];
        break;
      }
    }
    const localLid =
      shutFrame.named.jar && shutFrame.named.lid
        ? worldToLocal(shutFrame.named.jar.matrix, matPos(shutFrame.named.lid.matrix))
        : [NaN, NaN, NaN];
    const lidLocalY = localLid[1];

    const fEnd = frames[marks.sealEnd];
    const visibleCrumbs = fEnd.crumbs.filter((c) => !c.hidden);
    const ys = visibleCrumbs.map((c) => matPos(c.matrix)[1]);
    const yInRange = visibleCrumbs.length === 12 && ys.every((y) => y >= 0 && y <= 0.2);

    let maxCrumbMove = 0;
    const tailStart = Math.max(marks.sealStart + 1, marks.sealEnd - 29);
    for (let i = tailStart; i <= marks.sealEnd; i += 1) {
      const prevMap = new Map(frames[i - 1].crumbs.map((c) => [c.uuid, c]));
      for (const c of frames[i].crumbs) {
        if (c.hidden) continue;
        const p = prevMap.get(c.uuid);
        if (!p || p.hidden) continue;
        const move = dist3(matPos(c.matrix), matPos(p.matrix));
        if (move > maxCrumbMove) maxCrumbMove = move;
      }
    }
    const pass =
      Math.abs(lidLocalY - 1.32) <= 0.02 &&
      visibleCrumbs.length === 12 &&
      yInRange &&
      maxCrumbMove < 0.002;
    checkpoints.push({
      name: "seal-crumbs",
      pass,
      detail: `lidLocalY=${lidLocalY.toFixed(3)} crumbs=${visibleCrumbs.length} yInRange=${yInRange} maxMove=${maxCrumbMove.toFixed(4)}`,
    });
  }

  // 12. unseal
  {
    const openTargetTime = marks.unsealClickTime + 800;
    let openFrame = frames[marks.unsealEnd];
    for (let i = marks.unsealStart; i <= marks.unsealEnd; i += 1) {
      if (frames[i].t >= openTargetTime) {
        openFrame = frames[i];
        break;
      }
    }
    const lidY = openFrame.named.lid ? matPos(openFrame.named.lid.matrix)[1] : NaN;

    const crumbDeadline = marks.unsealClickTime + 600;
    let maxVisibleCrumbsAfter = 0;
    for (let i = marks.unsealStart; i <= marks.unsealEnd; i += 1) {
      if (frames[i].t >= crumbDeadline) {
        const count = frames[i].crumbs.filter((c) => !c.hidden).length;
        if (count > maxVisibleCrumbsAfter) maxVisibleCrumbsAfter = count;
      }
    }
    const tally = frames[marks.unsealEnd].dom.tally;
    const pass = lidY >= 2.8 && maxVisibleCrumbsAfter === 0 && tally === "Your Jar (5)";
    checkpoints.push({
      name: "unseal",
      pass,
      detail: `lidY=${lidY.toFixed(3)} crumbsAfter600ms=${maxVisibleCrumbsAfter} tally="${tally}"`,
    });
  }

  return checkpoints;
}

async function main() {
  const { armDir, pagePath } = parseArgs(process.argv.slice(2));
  const served = await serve(armDir);
  let browser;
  try {
    browser = await launch();
    const url = new URL(pagePath, served.url).href;
    const run1 = await runScenario(browser, url);
    const run2 = await runScenario(browser, url);

    const pageErrors = [...run1.pageErrors, ...run2.pageErrors];
    const foundJumps = findJumps(run1.frames);
    const checkpoints = evaluateCheckpoints(run1.frames, run1.marks, run1.buttons);
    const deterministic = checkDeterminism(run1.frames, run2.frames);
    const clean =
      pageErrors.length === 0 &&
      foundJumps.length === 0 &&
      checkpoints.every((c) => c.pass) &&
      deterministic.pass;

    console.log(
      JSON.stringify({
        clean,
        frames: run1.frames.length,
        pageErrors,
        jumps: foundJumps.length,
        worstJumps: [...foundJumps].sort((a, b) => b.px - a.px).slice(0, 10),
        checkpoints,
        deterministic,
      }),
    );
    if (!clean) process.exitCode = 1;
  } finally {
    await browser?.close();
    await served.close();
  }
}

const isEntry =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  main().catch((error) => {
    console.error(String(error?.stack ?? error));
    process.exitCode = 1;
  });
}
