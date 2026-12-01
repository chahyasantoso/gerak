import { createEngine } from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";
import { arc, backEase, ease, easeTo, kick, seeded, springTo } from "gerak/moves";

const clock = createFrameClock();
const engine = createEngine({ clock, writer: createDomWriter() });

const CYCLE_MS = 5600;
const OMEGA = (Math.PI * 2) / 560; // ~560ms per full stride

function createNode(parent, className, text, partName) {
  const node = document.createElement("div");
  node.className = className;
  if (text) node.textContent = text;
  if (partName) node.dataset.part = partName;
  parent.append(node);
  return node;
}

function spawnEl(parent, className, restPose, text, partName) {
  const node = createNode(parent, className, text, partName);
  return { node, el: engine.element(node, restPose) };
}

function spawnSvgPath(parent, d, stroke, strokeWidth, restPose) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "stroke-svg");
  svg.setAttribute("viewBox", "0 0 960 540");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("class", "stroke-path");
  path.setAttribute("d", d);
  path.setAttribute("pathLength", "100");
  path.setAttribute("stroke", stroke);
  path.setAttribute("stroke-width", String(strokeWidth));
  svg.append(path);
  parent.append(svg);
  return { node: path, el: engine.element(path, restPose), totalLen: path.getTotalLength() };
}

/** Move along an SVG path with tangent rotation. */
const followPath = (t, _s, { path, totalLen, ms }) => {
  if (t >= ms + 1) return null;
  const u = ease.cubicInOut(Math.min(1, Math.max(0, t / ms)));
  const pt = path.getPointAtLength(u * totalLen);
  const next = path.getPointAtLength(Math.min(totalLen, u * totalLen + 2));
  const rotate = Math.atan2(next.y - pt.y, next.x - pt.x) * (180 / Math.PI);
  return { x: pt.x, y: pt.y, rotate };
};

/** Procedural walk cycle moves */
const walkHipBob = (t) => ({ y: -Math.abs(Math.sin(t * OMEGA)) * 7 });
const walkTorso = (t) => ({ rotate: 10 + Math.sin(t * OMEGA * 2) * 3 });
const walkThigh = (t, _s, { phase }) => ({ rotate: Math.sin(t * OMEGA + phase) * 34 });
const walkShin = (t, _s, { phase }) => {
  const swing = Math.sin(t * OMEGA + phase);
  return { rotate: Math.max(0, swing) * 48 + 8 };
};
const walkArm = (t, _s, { phase }) => ({ rotate: Math.sin(t * OMEGA + phase + Math.PI) * 28 });
const walkForearm = (t, _s, { phase }) => {
  const swing = Math.sin(t * OMEGA + phase + Math.PI);
  return { rotate: -18 - Math.max(0, -swing) * 26 };
};
const walkScarf = (t) => ({ rotate: -12 + Math.sin(t * OMEGA * 2 - 0.6) * 14 });
const waveForearm = (t) => ({ rotate: -35 + Math.sin(t * 0.018) * 28 });

function buildStickman(parent) {
  const rig = spawnEl(parent, "rig", { x: -50, y: 0, rotate: 0, scaleX: 1, scaleY: 1 }, "", "rig");

  // Back limbs
  const legRUpper = spawnEl(rig.node, "limb thigh back", { rotate: 0 }, "", "leg-r-upper");
  const legRLower = spawnEl(legRUpper.node, "limb shin back", { rotate: 0 }, "", "leg-r-lower");

  const torso = spawnEl(rig.node, "limb torso", { rotate: 0 }, "", "torso");
  const armRUpper = spawnEl(torso.node, "limb arm-upper back", { rotate: 0 }, "", "arm-r-upper");
  const armRLower = spawnEl(
    armRUpper.node,
    "limb arm-lower back",
    { rotate: 0 },
    "",
    "arm-r-lower",
  );

  const head = spawnEl(torso.node, "head", { rotate: 0 }, "", "head");
  const scarf = spawnEl(torso.node, "scarf", { rotate: 0 }, "", "scarf");

  // Front limbs
  const legLUpper = spawnEl(rig.node, "limb thigh", { rotate: 0 }, "", "leg-l-upper");
  const legLLower = spawnEl(legLUpper.node, "limb shin", { rotate: 0 }, "", "leg-l-lower");

  const armLUpper = spawnEl(torso.node, "limb arm-upper", { rotate: 0 }, "", "arm-l-upper");
  const armLLower = spawnEl(armLUpper.node, "limb arm-lower", { rotate: 0 }, "", "arm-l-lower");

  const all = [
    rig,
    torso,
    head,
    scarf,
    legLUpper,
    legLLower,
    legRUpper,
    legRLower,
    armLUpper,
    armLLower,
    armRUpper,
    armRLower,
  ];

  all.forEach(({ el }) => el.lane("walk", { mode: "replace", order: 1 }));

  return {
    rig,
    torso,
    head,
    scarf,
    legLUpper,
    legLLower,
    legRUpper,
    legRLower,
    armLUpper,
    armLLower,
    armRUpper,
    armRLower,
    all,
  };
}

function playCycle(start) {
  const frame = document.getElementById("frame");

  // Scene 1: Night Grid
  const scene1 = spawnEl(frame, "scene-layer scene-1", { opacity: 1 });
  createNode(scene1.node, "grid");
  createNode(scene1.node, "ground");
  const label1 = spawnEl(
    scene1.node,
    "div",
    { y: 12, opacity: 0 },
    "scene 01 // night grid",
    "label-1",
  );
  const cap1 = spawnEl(scene1.node, "div", { y: 18, opacity: 0 }, "Approach & Leap", "cap-1");
  cap1.node.className = "caption";
  label1.node.className = "label";

  const portal = spawnEl(scene1.node, "portal", { scale: 0.2, opacity: 0 }, "", "portal");
  portal.el.run(
    easeTo,
    { to: { scale: 1, opacity: 1 }, ms: 500, ease: ease.backOut },
    { at: start + 200 },
  );
  portal.el.run(
    (t) => ({ scale: 1 + Math.sin(t * 0.006) * 0.08 }),
    {},
    { lane: "pulse", at: start + 700 },
  );

  label1.el.run(
    easeTo,
    { to: { y: 0, opacity: 1 }, ms: 360, ease: ease.quadOut },
    { at: start + 100 },
  );
  cap1.el.run(
    easeTo,
    { to: { y: 0, opacity: 1 }, ms: 420, ease: ease.cubicOut },
    { at: start + 180 },
  );

  // Transition wipe + Scene 2 (Golden Horizon)
  const wipe = spawnEl(frame, "div", { scale: 0, opacity: 0 }, "", "wipe");
  wipe.node.className = "wipe-circle";

  const scene2 = spawnEl(frame, "scene-layer scene-2", { scale: 0.92, opacity: 0 });
  createNode(scene2.node, "ground");
  const sun = spawnEl(scene2.node, "div", { y: 50, scale: 0.7, opacity: 0 }, "", "sun");
  sun.node.className = "sun";
  const label2 = spawnEl(
    scene2.node,
    "div",
    { y: 12, opacity: 0 },
    "scene 02 // golden horizon",
    "label-2",
  );
  label2.node.className = "label";
  const cap2 = spawnEl(scene2.node, "div", { y: 18, opacity: 0 }, "Portal Landing", "cap-2");
  cap2.node.className = "caption";

  // Stick man lives above both scenes so he crosses the transition seamlessly
  const man = buildStickman(frame);

  // Beat 1: Walk in (0 -> 1420ms)
  man.rig.el.run(easeTo, { to: { x: 245 }, ms: 1420, ease: ease.linear }, { at: start });
  man.rig.el.run(walkHipBob, {}, { lane: "walk", at: start });
  man.torso.el.run(walkTorso, {}, { lane: "walk", at: start });
  man.scarf.el.run(walkScarf, {}, { lane: "walk", at: start });
  man.legLUpper.el.run(walkThigh, { phase: 0 }, { lane: "walk", at: start });
  man.legLLower.el.run(walkShin, { phase: 0 }, { lane: "walk", at: start });
  man.legRUpper.el.run(walkThigh, { phase: Math.PI }, { lane: "walk", at: start });
  man.legRLower.el.run(walkShin, { phase: Math.PI }, { lane: "walk", at: start });
  man.armLUpper.el.run(walkArm, { phase: 0 }, { lane: "walk", at: start });
  man.armLLower.el.run(walkForearm, { phase: 0 }, { lane: "walk", at: start });
  man.armRUpper.el.run(walkArm, { phase: Math.PI }, { lane: "walk", at: start });
  man.armRLower.el.run(walkForearm, { phase: Math.PI }, { lane: "walk", at: start });

  // Beat 2: Release walk & crouch with anticipation (1420 -> 1760ms)
  const crouchAt = start + 1420;
  man.rig.el.run(
    easeTo,
    { to: { y: 12, scaleX: 1.14, scaleY: 0.82 }, ms: 260, ease: ease.quadOut },
    { at: crouchAt },
  );
  man.torso.el.run(easeTo, { to: { rotate: 26 }, ms: 260, ease: ease.quadOut }, { at: crouchAt });
  man.head.el.run(easeTo, { to: { rotate: -14 }, ms: 260, ease: ease.quadOut }, { at: crouchAt });
  man.legLUpper.el.run(
    easeTo,
    { to: { rotate: -34 }, ms: 260, ease: ease.quadOut },
    { at: crouchAt },
  );
  man.legLLower.el.run(
    easeTo,
    { to: { rotate: 62 }, ms: 260, ease: ease.quadOut },
    { at: crouchAt },
  );
  man.legRUpper.el.run(
    easeTo,
    { to: { rotate: -22 }, ms: 260, ease: ease.quadOut },
    { at: crouchAt },
  );
  man.legRLower.el.run(
    easeTo,
    { to: { rotate: 54 }, ms: 260, ease: ease.quadOut },
    { at: crouchAt },
  );
  man.armLUpper.el.run(
    easeTo,
    { to: { rotate: 46 }, ms: 260, ease: ease.quadOut },
    { at: crouchAt },
  );
  man.armRUpper.el.run(
    easeTo,
    { to: { rotate: 38 }, ms: 260, ease: ease.quadOut },
    { at: crouchAt },
  );
  man.scarf.el.run(easeTo, { to: { rotate: 16 }, ms: 260, ease: ease.quadOut }, { at: crouchAt });

  // Beat 3: Hero Leap & Mid-Air Flip (1760 -> 2620ms)
  const leapAt = start + 1760;
  const leapTrail = spawnSvgPath(
    scene1.node,
    "M 245 340 Q 402 10 560 340",
    "rgba(56, 189, 248, 0.55)",
    4,
    { draw: 0, opacity: 0 },
  );
  leapTrail.el.run(easeTo, { to: { opacity: 1 }, ms: 120 }, { at: leapAt });
  leapTrail.el.run(easeTo, { to: { draw: 1 }, ms: 780, ease: ease.cubicOut }, { at: leapAt });
  man.rig.el.run(arc, { to: { x: 560, y: 0 }, ms: 860, height: 175 }, { at: leapAt });
  man.rig.el.run(
    easeTo,
    { to: { scaleX: 0.88, scaleY: 1.15 }, ms: 160, ease: ease.quadOut },
    { at: leapAt },
  );
  man.rig.el.run(
    easeTo,
    { to: { scaleX: 1, scaleY: 1 }, ms: 240, ease: ease.quadInOut },
    { at: leapAt + 560 },
  );
  man.rig.el.run(
    easeTo,
    { to: { rotate: 360 }, ms: 700, ease: ease.cubicInOut },
    { at: leapAt + 80 },
  );

  // Tuck limbs mid-flip
  man.torso.el.run(easeTo, { to: { rotate: 18 }, ms: 220 }, { at: leapAt });
  man.legLUpper.el.run(easeTo, { to: { rotate: -58 }, ms: 220 }, { at: leapAt });
  man.legLLower.el.run(easeTo, { to: { rotate: 88 }, ms: 220 }, { at: leapAt });
  man.legRUpper.el.run(easeTo, { to: { rotate: -48 }, ms: 220 }, { at: leapAt });
  man.legRLower.el.run(easeTo, { to: { rotate: 82 }, ms: 220 }, { at: leapAt });
  man.armLUpper.el.run(easeTo, { to: { rotate: -120 }, ms: 220 }, { at: leapAt });
  man.armRUpper.el.run(easeTo, { to: { rotate: -110 }, ms: 220 }, { at: leapAt });
  man.scarf.el.run(easeTo, { to: { rotate: -38 }, ms: 220 }, { at: leapAt });

  // Scene Transition at leap apex (2120ms): Portal Wipe -> Scene 2
  const wipeAt = start + 2120;
  wipe.el.run(easeTo, { to: { opacity: 1 }, ms: 80 }, { at: wipeAt });
  wipe.el.run(easeTo, { to: { scale: 26 }, ms: 560, ease: ease.expoInOut }, { at: wipeAt });
  scene2.el.run(
    easeTo,
    { to: { opacity: 1, scale: 1 }, ms: 460, ease: ease.cubicOut },
    { at: wipeAt + 160 },
  );
  wipe.el.run(easeTo, { to: { opacity: 0 }, ms: 240 }, { at: wipeAt + 420 });
  sun.el.run(
    springTo,
    { to: { y: 0, scale: 1 }, stiffness: 130, damping: 15 },
    { at: wipeAt + 240 },
  );
  sun.el.run(easeTo, { to: { opacity: 1 }, ms: 300 }, { at: wipeAt + 240 });
  label2.el.run(
    easeTo,
    { to: { y: 0, opacity: 1 }, ms: 340, ease: ease.quadOut },
    { at: wipeAt + 300 },
  );
  cap2.el.run(
    easeTo,
    { to: { y: 0, opacity: 1 }, ms: 400, ease: ease.cubicOut },
    { at: wipeAt + 380 },
  );

  // Beat 4: Impact Landing (2620ms) + Dust Particles
  const landAt = start + 2620;
  man.rig.el.run(
    kick,
    { speed: { y: 150, scaleY: -1.3, scaleX: 1.0 }, stiffness: 280, damping: 14 },
    { lane: "impact", at: landAt },
  );
  man.torso.el.run(springTo, { to: { rotate: 0 }, stiffness: 190, damping: 16 }, { at: landAt });
  man.head.el.run(springTo, { to: { rotate: 0 }, stiffness: 190, damping: 16 }, { at: landAt });
  man.legLUpper.el.run(
    springTo,
    { to: { rotate: -10 }, stiffness: 210, damping: 17 },
    { at: landAt },
  );
  man.legLLower.el.run(
    springTo,
    { to: { rotate: 10 }, stiffness: 210, damping: 17 },
    { at: landAt },
  );
  man.legRUpper.el.run(
    springTo,
    { to: { rotate: 10 }, stiffness: 210, damping: 17 },
    { at: landAt },
  );
  man.legRLower.el.run(
    springTo,
    { to: { rotate: 0 }, stiffness: 210, damping: 17 },
    { at: landAt },
  );
  man.armRUpper.el.run(
    springTo,
    { to: { rotate: 16 }, stiffness: 180, damping: 15 },
    { at: landAt },
  );
  man.armRLower.el.run(
    springTo,
    { to: { rotate: -12 }, stiffness: 180, damping: 15 },
    { at: landAt },
  );
  man.scarf.el.run(springTo, { to: { rotate: 8 }, stiffness: 140, damping: 12 }, { at: landAt });

  // Dust particles on landing
  const rand = seeded(42);
  const particles = Array.from({ length: 6 }, (_, i) => {
    const dir = i % 2 === 0 ? -1 : 1;
    const p = spawnEl(frame, "particle", { x: 556, y: 0, scale: 1, opacity: 0 }, "", `dust-${i}`);
    p.el.run(easeTo, { to: { opacity: 0.9 }, ms: 60 }, { at: landAt });
    p.el.run(
      arc,
      { to: { x: 556 + dir * (28 + rand() * 55), y: 4 }, ms: 460, height: 18 + rand() * 26 },
      { at: landAt },
    );
    p.el.run(
      easeTo,
      { to: { scale: 0, opacity: 0 }, ms: 340, ease: ease.quadIn },
      { at: landAt + 140 },
    );
    return p;
  });

  // Beat 5: Victory Wave + Path-Following Stroke Ribbon (2900 -> 4500ms)
  const waveAt = start + 2900;
  man.armLUpper.el.run(
    easeTo,
    { to: { rotate: -145 }, ms: 320, ease: backEase({ mode: "out", amount: 1.2 }) },
    { at: waveAt },
  );
  man.armLLower.el.run(waveForearm, {}, { lane: "wave", at: waveAt + 280 });

  const traceAt = start + 2950;
  const ribbon = spawnSvgPath(
    scene2.node,
    "M 80 396 C 210 230, 350 430, 500 250 S 760 200, 900 310",
    "rgba(253, 224, 71, 0.72)",
    3.5,
    { draw: 0, opacity: 0 },
  );
  ribbon.el.run(easeTo, { to: { opacity: 1 }, ms: 120 }, { at: traceAt });
  ribbon.el.run(easeTo, { to: { draw: 1 }, ms: 1450, ease: ease.cubicInOut }, { at: traceAt });

  const comet = spawnEl(
    scene2.node,
    "comet",
    { x: 80, y: 396, rotate: -45, opacity: 0 },
    "",
    "comet",
  );
  comet.el.run(easeTo, { to: { opacity: 1 }, ms: 100 }, { at: traceAt });
  comet.el.run(
    followPath,
    { path: ribbon.node, totalLen: ribbon.totalLen, ms: 1450 },
    { at: traceAt },
  );
  comet.el.run(easeTo, { to: { opacity: 0 }, ms: 220 }, { at: traceAt + 1350 });

  // Beat 6: Curtain Wipe back to Scene 1 (4600 -> 5400ms)
  const curtain = spawnEl(frame, "curtain", { scaleX: 0 }, "", "curtain");
  curtain.el.run(
    easeTo,
    { to: { scaleX: 1 }, ms: 760, ease: ease.sineInOut },
    { at: start + 4600 },
  );

  return {
    releaseWalkAt: crouchAt,
    releasedWalk: false,
    cleanupAt: start + CYCLE_MS - 120,
    releaseWalk() {
      man.all.forEach(({ el }) => el.release("walk", { ms: 150 }));
    },
    cleanup() {
      [
        scene1,
        label1,
        cap1,
        portal,
        leapTrail,
        wipe,
        scene2,
        sun,
        label2,
        cap2,
        ribbon,
        comet,
        curtain,
        ...man.all,
        ...particles,
      ].forEach((item) => {
        item.node.dataset.leaving = "true";
        item.el.remove();
      });
      frame.replaceChildren();
    },
  };
}

let currentStart = clock.now() + 100;
let current = playCycle(currentStart);
let cleaned = false;

function loop() {
  const now = clock.now();
  if (!current.releasedWalk && now >= current.releaseWalkAt) {
    current.releaseWalk();
    current.releasedWalk = true;
  }
  if (!cleaned && now >= current.cleanupAt) {
    current.cleanup();
    cleaned = true;
  }
  if (now >= currentStart + CYCLE_MS) {
    currentStart += CYCLE_MS;
    current = playCycle(currentStart);
    cleaned = false;
  }
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
