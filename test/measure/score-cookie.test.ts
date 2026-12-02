import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseNoteTilt } from "../../measure/score-cookie.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCORER = join(ROOT, "measure", "score-cookie.mjs");
const THREE_MODULE = join(ROOT, "node_modules", "three", "build", "three.module.js");
const THREE_CORE = join(ROOT, "node_modules", "three", "build", "three.core.js");

interface CheckpointResult {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
}

interface DeterminismResult {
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
    readonly prev: readonly [number, number];
    readonly at: number;
  }[];
  readonly checkpoints: readonly CheckpointResult[];
  readonly deterministic: DeterminismResult;
}

interface FixtureOptions {
  readonly instantAdd?: boolean;
  readonly noPointerSmooth?: boolean;
  readonly randomCrumbs?: boolean;
  readonly halfRoll?: boolean;
  readonly restartDot?: boolean;
  readonly scrollFromEvents?: boolean;
  readonly hideOnRemove?: boolean;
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
    !Array.isArray(data.checkpoints) ||
    !isRecord(data.deterministic) ||
    typeof data.deterministic.pass !== "boolean" ||
    typeof data.deterministic.detail !== "string"
  ) {
    throw new TypeError("report is missing required fields");
  }
  const pageErrors = data.pageErrors.map((e) => {
    if (typeof e !== "string") throw new TypeError("pageError must be a string");
    return e;
  });
  const worstJumps = data.worstJumps.map((j) => {
    if (
      !isRecord(j) ||
      typeof j.name !== "string" ||
      typeof j.px !== "number" ||
      typeof j.at !== "number" ||
      !Array.isArray(j.prev) ||
      j.prev.length !== 2 ||
      typeof j.prev[0] !== "number" ||
      typeof j.prev[1] !== "number"
    ) {
      throw new TypeError("invalid jump entry");
    }
    return { name: j.name, px: j.px, prev: [j.prev[0], j.prev[1]] as const, at: j.at };
  });
  const checkpoints = data.checkpoints.map((c) => {
    if (
      !isRecord(c) ||
      typeof c.name !== "string" ||
      typeof c.pass !== "boolean" ||
      typeof c.detail !== "string"
    ) {
      throw new TypeError("invalid checkpoint entry");
    }
    return { name: c.name, pass: c.pass, detail: c.detail };
  });
  return {
    clean: data.clean,
    frames: data.frames,
    pageErrors,
    jumps: data.jumps,
    worstJumps,
    checkpoints,
    deterministic: { pass: data.deterministic.pass, detail: data.deterministic.detail },
  };
}

function fixtureHtml(options: FixtureOptions): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; background: #F7F0E6; color: #3D2216; font-family: system-ui, sans-serif; }
      canvas { position: fixed; inset: 0; width: 1280px; height: 720px; pointer-events: none; }
      section { position: relative; width: 1280px; }
      #hero { height: 1440px; }
      #flavours { height: 2880px; }
      #builder { height: 720px; }
      .sticky { position: sticky; top: 0; height: 720px; width: 1280px; padding: 32px; }
      .note-wrap { perspective: 800px; width: 320px; margin-top: 24px; }
      [data-part="note"] { background: #EFE7DB; padding: 16px; border-radius: 8px; }
      .dots { display: flex; gap: 8px; margin-top: 12px; }
      .panel { position: absolute; right: 32px; top: 48px; width: 340px; background: #EFE7DB; padding: 16px; border-radius: 10px; }
      .row { display: flex; justify-content: space-between; align-items: center; margin: 8px 0; }
      button { padding: 6px 12px; cursor: pointer; }
    </style>
    <script type="importmap">
      { "imports": { "three": "./three.module.js" } }
    </script>
  </head>
  <body>
    <canvas id="c" width="1280" height="720"></canvas>
    <section id="hero"><div class="sticky"><h1>Warm Batch</h1></div></section>
    <section id="flavours">
      <div class="sticky">
        <div data-part="counter">01 / 04</div>
        <h2 data-part="title">Brown Butter Choc Chip</h2>
        <div class="dots">
          <button data-part="dot-0">1</button>
          <button data-part="dot-1">2</button>
          <button data-part="dot-2">3</button>
          <button data-part="dot-3">4</button>
        </div>
        <div class="note-wrap"><div data-part="note">Tagline and price</div></div>
      </div>
    </section>
    <section id="builder">
      <div class="sticky">
        <div class="panel">
          <div class="row"><span>Brown Butter</span><div><button data-part="add-0">+</button><button data-part="remove-0">-</button></div></div>
          <div class="row"><span>Matcha</span><div><button data-part="add-1">+</button><button data-part="remove-1">-</button></div></div>
          <div class="row"><span>Double Dark</span><div><button data-part="add-2">+</button><button data-part="remove-2">-</button></div></div>
          <div class="row"><span>Pecan Oat</span><div><button data-part="add-3">+</button><button data-part="remove-3">-</button></div></div>
          <div data-part="tally">Your Jar (0)</div>
          <button data-part="seal">Seal jar</button>
        </div>
      </div>
    </section>
    <script type="module">
      import * as THREE from "three";

      const OPTIONS = ${JSON.stringify(options)};
      const FLAVOURS = [
        { name: "Brown Butter Choc Chip", color: 0xc58d56 },
        { name: "Matcha White Choc", color: 0x7f9965 },
        { name: "Double Dark Sea Salt", color: 0x4e2e20 },
        { name: "Toasted Pecan Oat", color: 0xb77c49 },
      ];

      const canvas = document.getElementById("c");
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
      renderer.setPixelRatio(1);
      renderer.setSize(1280, 720, false);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(35, 1280 / 720, 0.1, 100);
      camera.position.set(0, 1.4, 7);
      camera.lookAt(0, 0.8, 0);
      camera.updateMatrixWorld(true);

      const jar = new THREE.Group();
      jar.name = "jar";
      jar.scale.setScalar(1.5);
      const jarBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.6, 0.6, 1.36, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 }),
      );
      jarBody.position.y = 0.68;
      jar.add(jarBody);
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.62, 0.08, 12),
        new THREE.MeshBasicMaterial({ color: 0x3d2216 }),
      );
      lid.name = "lid";
      lid.position.set(0, 1.32, 0);
      jar.add(lid);
      scene.add(jar);

      const cookieGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.16, 16);
      const flavourCookies = FLAVOURS.map((f, i) => {
        const m = new THREE.Mesh(
          cookieGeo,
          new THREE.MeshBasicMaterial({ color: f.color, transparent: true, opacity: 1 }),
        );
        m.name = "cookie-" + i;
        scene.add(m);
        return m;
      });

      const counterEl = document.querySelector('[data-part="counter"]');
      const titleEl = document.querySelector('[data-part="title"]');
      const tallyEl = document.querySelector('[data-part="tally"]');
      const noteEl = document.querySelector('[data-part="note"]');

      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const smoothstep = (a, b, x) => {
        const u = clamp((x - a) / (b - a), 0, 1);
        return u * u * (3 - 2 * u);
      };
      const mix = (a, b, u) => a + (b - a) * u;
      const spring = (val, vel, target, omega, dt) => {
        const f = 1 + 2 * dt * omega;
        const oo = omega * omega;
        const hoo = dt * oo;
        const hhoo = dt * hoo;
        const detInv = 1 / (f + hhoo);
        const detX = f * val + dt * vel + hhoo * target;
        const detV = vel + hoo * (target - val);
        return [detX * detInv, detV * detInv];
      };

      function unprojectZ0(clientX, clientY) {
        const ndc = new THREE.Vector3((clientX / 1280) * 2 - 1, -(clientY / 720) * 2 + 1, 0.5);
        ndc.unproject(camera);
        const dir = ndc.sub(camera.position);
        const t = -camera.position.z / dir.z;
        return camera.position.clone().add(dir.multiplyScalar(t));
      }

      function mulberry32(seed) {
        let s = seed >>> 0;
        return () => {
          s = (s + 0x6d2b79f5) >>> 0;
          let t = Math.imul(s ^ (s >>> 15), 1 | s);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }

      let rawPx = 0, rawPy = 0;
      let px = 0, vpx = 0, py = 0, vpy = 0;
      window.addEventListener("pointermove", (e) => {
        rawPx = (e.clientX / 1280) * 2 - 1;
        rawPy = (e.clientY / 720) * 2 - 1;
      });
      window.addEventListener("mousemove", (e) => {
        rawPx = (e.clientX / 1280) * 2 - 1;
        rawPy = (e.clientY / 720) * 2 - 1;
      });

      let selectedFlavour = 0;
      let lastZone = 0;
      let activeA = 0, velA = 0;

      function setSelected(k) {
        selectedFlavour = k;
        counterEl.textContent = "0" + (k + 1) + " / 04";
        titleEl.textContent = FLAVOURS[k].name;
      }

      for (let k = 0; k < 4; k += 1) {
        document.querySelector('[data-part="dot-' + k + '"]').addEventListener("click", () => {
          if (OPTIONS.restartDot && Math.abs(velA) > 0.5) {
            activeA = 0;
            velA = 0;
          }
          setSelected(k);
        });
      }

      const jarCookies = [];
      let sealed = false;
      let sealAnim = null;
      let crumbs = [];

      function updateTally() {
        const count = jarCookies.filter((c) => c.slot >= 0).length;
        tallyEl.textContent = "Your Jar (" + count + ")";
      }

      function buttonWorldPos(part) {
        const r = document.querySelector('[data-part="' + part + '"]').getBoundingClientRect();
        return unprojectZ0(r.left + r.width / 2, r.top + r.height / 2);
      }

      function slotY(slot) {
        return 0.24 + 0.24 * slot;
      }

      function addFlavour(flavour, now) {
        const active = jarCookies.filter((c) => c.slot >= 0);
        if (sealed || active.length >= 6) return;
        const slot = active.length;
        const start = buttonWorldPos("add-" + flavour);
        const mesh = new THREE.Mesh(
          cookieGeo,
          new THREE.MeshBasicMaterial({ color: FLAVOURS[flavour].color, transparent: true, opacity: 1 }),
        );
        mesh.name = "jar-cookie";
        mesh.scale.setScalar(1.5);
        mesh.position.copy(start);
        mesh.userData = { flavour, slot };
        scene.add(mesh);
        jarCookies.push({
          mesh,
          flavour,
          slot,
          mode: "enter",
          startTime: now,
          startPos: start.clone(),
          yPos: start.y,
          yVel: 0,
        });
        updateTally();
      }

      function removeFlavour(flavour, now) {
        const candidates = jarCookies.filter((c) => c.slot >= 0 && c.flavour === flavour);
        if (candidates.length === 0) return;
        candidates.sort((a, b) => b.slot - a.slot);
        const target = candidates[0];
        const removedSlot = target.slot;
        target.slot = -1;
        target.mesh.userData.slot = -1;
        target.mode = "exit";
        target.startTime = now;
        target.startPos = target.mesh.position.clone();
        target.endPos = buttonWorldPos("remove-" + flavour);

        for (const c of jarCookies) {
          if (c.slot > removedSlot) {
            c.slot -= 1;
            c.mesh.userData.slot = c.slot;
            if (c.mode === "settled") {
              c.yPos = c.mesh.position.y;
              c.yVel = 0;
            }
          }
        }
        if (sealed) {
          sealed = false;
          sealAnim = { fromY: lid.position.y, fromRx: lid.rotation.x, toY: 1.92, toRx: -0.35, start: now, dur: 480, burst: false };
          for (const cr of crumbs) {
            cr.fadeStart = now;
          }
        }
        updateTally();
      }

      function spawnCrumbs(now) {
        for (const cr of crumbs) scene.remove(cr.mesh);
        crumbs = [];
        const rand = OPTIONS.randomCrumbs ? Math.random : mulberry32(42);
        const geo = new THREE.SphereGeometry(0.05, 6, 6);
        for (let i = 0; i < 12; i += 1) {
          const angle = (i / 12) * Math.PI * 2 + (rand() - 0.5) * 0.2;
          const r = 0.6 * 1.5;
          const mesh = new THREE.Mesh(
            geo,
            new THREE.MeshBasicMaterial({ color: 0xb77c49, transparent: true, opacity: 1 }),
          );
          mesh.name = "crumb";
          const x = jar.position.x + Math.cos(angle) * r;
          const y = 1.36 * 1.5;
          const z = jar.position.z + Math.sin(angle) * r;
          mesh.position.set(x, y, z);
          scene.add(mesh);
          const speed = 0.8 + rand() * 0.7;
          crumbs.push({
            mesh,
            vx: Math.cos(angle) * speed,
            vy: 1.2 + rand() * 1.0,
            vz: Math.sin(angle) * speed,
            fadeStart: null,
          });
        }
      }

      for (let k = 0; k < 4; k += 1) {
        document.querySelector('[data-part="add-' + k + '"]').addEventListener("click", () => addFlavour(k, performance.now()));
        document.querySelector('[data-part="remove-' + k + '"]').addEventListener("click", () => removeFlavour(k, performance.now()));
      }
      document.querySelector('[data-part="seal"]').addEventListener("click", () => {
        if (sealed || jarCookies.filter((c) => c.slot >= 0).length < 6) return;
        sealed = true;
        sealAnim = { fromY: lid.position.y, fromRx: lid.rotation.x, toY: 1.32, toRx: 0, start: performance.now(), dur: 560, burst: true };
      });

      let eventScrollY = 0;
      let slowScrollY = 0;
      window.addEventListener("scroll", () => {
        eventScrollY = window.scrollY;
      });

      let lastTime = 0;
      function tick(now) {
        if (OPTIONS.scrollFromEvents && window.scrollY !== slowScrollY) {
          slowScrollY = window.scrollY;
          const until = Date.now() + 25;
          while (Date.now() < until) renderer.getContext().finish();
        }
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        lastTime = now;

        if (OPTIONS.noPointerSmooth) {
          px = rawPx;
          py = rawPy;
        } else {
          [px, vpx] = spring(px, vpx, rawPx, 10, dt);
          [py, vpy] = spring(py, vpy, rawPy, 10, dt);
        }

        const s = OPTIONS.scrollFromEvents ? eventScrollY : window.scrollY;
        const zone = s < 1980 ? 0 : s < 2520 ? 1 : s < 3060 ? 2 : 3;
        if (zone !== lastZone) {
          lastZone = zone;
          setSelected(zone);
        }

        [activeA, velA] = spring(activeA, velA, selectedFlavour, 8.5, dt);

        // Jar position & pointer tilt
        const uHand = smoothstep(720, 1440, s);
        const uBuild = smoothstep(3600, 4320, s);
        jar.position.set(mix(mix(0, -6, uHand), -1.6, uBuild), 0, 0);
        jar.rotation.order = "YXZ";
        jar.rotation.y = (12 * px * Math.PI) / 180;
        jar.rotation.x = (6 * py * Math.PI) / 180;

        // Lid
        if (sealAnim) {
          const u = smoothstep(0, 1, (now - sealAnim.start) / sealAnim.dur);
          lid.position.set(0, mix(sealAnim.fromY, sealAnim.toY, u), 0);
          lid.rotation.x = mix(sealAnim.fromRx, sealAnim.toRx, u);
          if (u >= 1) {
            const doBurst = sealAnim.burst;
            sealAnim = null;
            if (doBurst) spawnCrumbs(now);
          }
        } else if (sealed) {
          lid.position.set(0, 1.32, 0);
          lid.rotation.x = 0;
        } else {
          const uLid = smoothstep(0, 720, s);
          lid.position.set(0, mix(1.32, 1.92, uLid), 0);
          lid.rotation.x = mix(0, -0.35, uLid);
        }

        // Flavour cookies
        const uRise = smoothstep(120, 480, s);
        const uPresent = smoothstep(480, 720, s);
        const uTurn = smoothstep(120, 720, s);
        const fadeOut = 1 - smoothstep(3600, 4320, s);
        const rollFactor = OPTIONS.halfRoll ? 2 : 4.5;

        for (let i = 0; i < 4; i += 1) {
          const m = flavourCookies[i];
          m.material.opacity = fadeOut;
          if (i === 0 && s < 720) {
            const x = mix(0, 1.8, uPresent);
            const y = mix(mix(0.75, 2.6, uRise), 0.8, uPresent);
            const z = mix(mix(0, 0.8, uRise), 0, uPresent);
            m.position.set(x, y, z);
            m.scale.setScalar(mix(1.5, 2.4, uPresent));
            m.rotation.order = "ZYX";
            m.rotation.set(mix(0, Math.PI / 2, uTurn), 0, 0);
          } else {
            m.position.set(1.8 + (i - activeA) * 4.5, 0.8, 0);
            m.scale.setScalar(2.4);
            m.rotation.order = "ZYX";
            m.rotation.set(Math.PI / 2, 0, rollFactor * activeA);
          }
        }

        // Note tilt
        noteEl.style.transform = "rotateY(" + (10 * px) + "deg) rotateX(" + (-8 * py) + "deg)";

        // Jar cookies
        for (let i = jarCookies.length - 1; i >= 0; i -= 1) {
          const c = jarCookies[i];
          if (c.mode === "enter") {
            const u = clamp((now - c.startTime) / 620, 0, 1);
            const targetX = jar.position.x;
            const targetY = jar.position.y + slotY(c.slot);
            const targetZ = jar.position.z;
            c.framesSeen = (c.framesSeen ?? 0) + 1;
            if (OPTIONS.instantAdd && c.framesSeen > 1) {
              c.mesh.position.set(targetX, targetY, targetZ);
              c.mode = "settled";
              c.yPos = targetY;
              c.yVel = 0;
            } else if (OPTIONS.instantAdd) {
              c.mesh.position.copy(c.startPos);
            } else {
              const e = smoothstep(0, 1, u);
              const arcY = mix(c.startPos.y, targetY, e) + 4 * e * (1 - e) * 1.8;
              c.mesh.position.set(mix(c.startPos.x, targetX, e), arcY, mix(c.startPos.z, targetZ, e));
              if (u >= 1) {
                c.mode = "settled";
                c.yPos = targetY;
                c.yVel = 0;
              }
            }
          } else if (c.mode === "settled") {
            const targetY = jar.position.y + slotY(c.slot);
            [c.yPos, c.yVel] = spring(c.yPos, c.yVel, targetY, 22, dt);
            c.mesh.position.set(jar.position.x, c.yPos, jar.position.z);
          } else if (c.mode === "exit") {
            const u = clamp((now - c.startTime) / 560, 0, 1);
            const e = smoothstep(0, 1, u);
            const arcY = mix(c.startPos.y, c.endPos.y, e) + 4 * e * (1 - e) * 1.2;
            c.mesh.position.set(mix(c.startPos.x, c.endPos.x, e), arcY, mix(c.startPos.z, c.endPos.z, e));
            c.mesh.material.opacity = OPTIONS.hideOnRemove ? 0 : 1 - clamp((u - 0.7) / 0.3, 0, 1);
            if (u >= 1) {
              scene.remove(c.mesh);
              jarCookies.splice(i, 1);
            }
          }
        }

        // Crumbs
        for (let i = crumbs.length - 1; i >= 0; i -= 1) {
          const cr = crumbs[i];
          if (cr.fadeStart !== null) {
            const u = clamp((now - cr.fadeStart) / 300, 0, 1);
            cr.mesh.material.opacity = 1 - u;
            if (u >= 1) {
              scene.remove(cr.mesh);
              crumbs.splice(i, 1);
              continue;
            }
          }
          cr.vy -= 9.8 * dt;
          cr.mesh.position.x += cr.vx * dt;
          cr.mesh.position.y += cr.vy * dt;
          cr.mesh.position.z += cr.vz * dt;
          if (cr.mesh.position.y < 0.05) {
            cr.mesh.position.y = 0.05;
            cr.vy = Math.abs(cr.vy) > 0.3 ? -cr.vy * 0.35 : 0;
            cr.vx *= 0.6;
            cr.vz *= 0.6;
            if (Math.hypot(cr.vx, cr.vz) < 0.02) {
              cr.vx = 0;
              cr.vz = 0;
            }
          }
        }

        renderer.render(scene, camera);
        if (!window.cookie) window.cookie = { scene, camera };
        requestAnimationFrame(tick);
      }

      tick(performance.now());
    </script>
  </body>
</html>`;
}

function runScorer(options: FixtureOptions): {
  readonly code: number | null;
  readonly report: ScoreReport;
  readonly raw: string;
} {
  const dir = mkdtempSync(join(tmpdir(), "gerak-cookie-score-"));
  try {
    copyFileSync(THREE_MODULE, join(dir, "three.module.js"));
    copyFileSync(THREE_CORE, join(dir, "three.core.js"));
    writeFileSync(join(dir, "index.html"), fixtureHtml(options));
    const run = spawnSync(process.execPath, [SCORER, dir, "index.html"], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 240_000,
    });
    const raw = run.stdout.trim();
    if (!raw)
      throw new Error(
        `scorer produced no stdout (${String(run.error ?? run.signal)}; stderr: ${run.stderr})`,
      );
    return { code: run.status, report: parseReport(raw), raw };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("parseNoteTilt", () => {
  it("derives rotateY and rotateX with perspective on parent or inline in transform", () => {
    const ry = (10 * Math.PI) / 180;
    const rx = (8 * Math.PI) / 180;
    const cy = Math.cos(ry),
      sy = Math.sin(ry);
    const cx = Math.cos(rx),
      sx = Math.sin(rx);
    // Column-major Ry(10deg) * Rx(8deg)
    const noPersp = [cy, 0, -sy, 0, sy * sx, cx, cy * sx, 0, sy * cx, -sx, cy * cx, 0, 0, 0, 0, 1];
    // Left-multiplying by perspective(800px) modifies only row 3 (indices 3, 7, 11, 15).
    const withPersp = [...noPersp];
    withPersp[3] = -(-sy) / 800;
    withPersp[7] = -(cy * sx) / 800;
    withPersp[11] = -(cy * cx) / 800;

    const a = parseNoteTilt(`matrix3d(${noPersp.join(", ")})`);
    const b = parseNoteTilt(`matrix3d(${withPersp.join(", ")})`);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a?.rotateY).toBeCloseTo(10, 5);
    expect(a?.rotateX).toBeCloseTo(8, 5);
    expect(b?.rotateY).toBeCloseTo(10, 5);
    expect(b?.rotateX).toBeCloseTo(8, 5);
  });
});

describe("measure/score-cookie.mjs", () => {
  it("passes a clean reference page built from the brief", { timeout: 60_000 }, () => {
    const { code, report } = runScorer({});
    expect(report.pageErrors).toEqual([]);
    expect(report.jumps, JSON.stringify(report.worstJumps)).toBe(0);
    for (const checkpoint of report.checkpoints) {
      expect(checkpoint.pass, `${checkpoint.name}: ${checkpoint.detail}`).toBe(true);
    }
    expect(report.deterministic.pass, report.deterministic.detail).toBe(true);
    expect(report.clean).toBe(true);
    expect(code).toBe(0);
  });

  it("catches (a) an add that puts the cookie straight into its slot", { timeout: 60_000 }, () => {
    const { code, report } = runScorer({ instantAdd: true });
    const byName = new Map(report.checkpoints.map((c) => [c.name, c]));
    expect(code).toBe(1);
    expect(report.clean).toBe(false);
    expect(report.jumps).toBeGreaterThan(0);
    expect(byName.get("fill")?.pass).toBe(false);
  });

  it("catches (b) a pointer tilt with no smoothing", { timeout: 60_000 }, () => {
    const { code, report } = runScorer({ noPointerSmooth: true });
    const byName = new Map(report.checkpoints.map((c) => [c.name, c]));
    expect(code).toBe(1);
    expect(report.clean).toBe(false);
    expect(byName.get("pointer-tilt")?.pass).toBe(false);
  });

  it(
    "scores a page that reads the scroll only in scroll events clean",
    { timeout: 300_000 },
    () => {
      const { code, report } = runScorer({ scrollFromEvents: true });
      const failed = report.checkpoints.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`);
      expect(failed).toEqual([]);
      expect(report.clean).toBe(true);
      expect(code).toBe(0);
    },
  );

  it("catches (c) crumbs from Math.random", { timeout: 60_000 }, () => {
    const { code, report } = runScorer({ randomCrumbs: true });
    expect(code).toBe(1);
    expect(report.clean).toBe(false);
    expect(report.deterministic.pass).toBe(false);
  });

  it("catches (d) a roll whose turn is 2*a", { timeout: 60_000 }, () => {
    const { code, report } = runScorer({ halfRoll: true });
    const byName = new Map(report.checkpoints.map((c) => [c.name, c]));
    expect(code).toBe(1);
    expect(report.clean).toBe(false);
    expect(byName.get("roll")?.pass).toBe(false);
  });

  it(
    "catches (e) a dot click that restarts the row from flavour 0 mid-roll as a jump",
    { timeout: 60_000 },
    () => {
      const { code, report } = runScorer({ restartDot: true });
      expect(code).toBe(1);
      expect(report.clean).toBe(false);
      expect(report.jumps).toBeGreaterThan(0);
      const rowJump = report.worstJumps.find((j) => j.name.startsWith("cookie-"));
      expect(rowJump, JSON.stringify(report.worstJumps)).toBeDefined();
      if (rowJump) {
        expect(rowJump.px).toBeGreaterThan(3 * Math.max(rowJump.prev[0], rowJump.prev[1]));
      }
    },
  );

  it(
    "catches (h) a removed cookie hidden on the click (opacity 0 at once while it flies)",
    { timeout: 60_000 },
    () => {
      const { code, report } = runScorer({ hideOnRemove: true });
      const byName = new Map(report.checkpoints.map((c) => [c.name, c]));
      expect(code).toBe(1);
      expect(report.clean).toBe(false);
      expect(byName.get("remove-shift")?.pass).toBe(false);
    },
  );
});
