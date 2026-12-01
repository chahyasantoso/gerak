import { createEngine } from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";
import { arc, backEase, ease, easeTo, kick, springTo } from "gerak/moves";

const clock = createFrameClock();
const engine = createEngine({ clock, writer: createDomWriter() });

const CYCLE_MS = 4800;
const LETTERS = [..."gerak"];
const TAGS = ["continuous", "composable", "deterministic"];

/** Create a node, attach it to parent, and register it with gerak. */
function spawn(parent, tag, className, text, partName, restPose) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  if (partName) node.dataset.part = partName;
  parent.append(node);
  return { node, el: engine.element(node, restPose) };
}

/** Play one full 4.8s motion-graphics bumper cycle starting at `start`. */
function playCycle(start) {
  const stageRoot = document.getElementById("stage");
  const scene = spawn(stageRoot, "div", "stage", "", "", { scale: 1.08, y: 12, opacity: 1 });
  const root = scene.node;
  scene.el.run(easeTo, { to: { scale: 1, y: 0 }, ms: 1200, ease: ease.cubicOut }, { at: start });

  // Beat 1: Badge + kinetic title
  const badge = spawn(root, "div", "badge", "motion engine", "badge", { y: -28, opacity: 0 });
  badge.el.run(springTo, { to: { y: 0 }, stiffness: 200, damping: 18 }, { at: start + 80 });
  badge.el.run(easeTo, { to: { opacity: 1 }, ms: 260, ease: ease.quadOut }, { at: start + 80 });

  const letters = LETTERS.map((char, i) => {
    const item = spawn(getOrCreateContainer(root, "title"), "span", "letter", char, `letter-${i}`, {
      y: -110,
      rotate: -18,
      scale: 0.7,
      opacity: 0,
    });
    const at = start + 180 + i * 75;
    item.el.run(arc, { to: { y: 0, rotate: 0, scale: 1 }, ms: 540, height: 32 }, { at });
    item.el.run(easeTo, { to: { opacity: 1 }, ms: 220, ease: ease.quadOut }, { at });
    item.el.run(kick, { speed: { rotate: 140 } }, { lane: "settle", at: at + 540 });
    return item;
  });

  // Beat 2: Accent bar wipe + orbiting dot + feature pills
  const bar = spawn(root, "div", "bar", "", "bar", { scaleX: 0, opacity: 1 });
  bar.el.run(easeTo, { to: { scaleX: 1 }, ms: 560, ease: ease.expoOut }, { at: start + 760 });

  const dot = spawn(root, "div", "dot", "", "dot", { x: -20, y: 0, scale: 0, opacity: 0 });
  dot.el.run(
    easeTo,
    { to: { scale: 1, opacity: 1 }, ms: 200, ease: ease.backOut },
    { at: start + 820 },
  );
  dot.el.run(arc, { to: { x: 430, y: 0 }, ms: 720, height: -54 }, { at: start + 900 });
  dot.el.run(
    kick,
    { speed: { y: -260 }, stiffness: 220, damping: 11 },
    { lane: "hop", at: start + 1620 },
  );

  const pills = TAGS.map((label, i) => {
    const item = spawn(getOrCreateContainer(root, "pills"), "div", "pill", label, `pill-${i}`, {
      y: 36,
      scale: 0.85,
      opacity: 0,
    });
    const at = start + 1350 + i * 110;
    item.el.run(
      easeTo,
      { to: { y: 0, scale: 1 }, ms: 440, ease: backEase({ mode: "out", amount: 1.4 }) },
      { at },
    );
    item.el.run(easeTo, { to: { opacity: 1 }, ms: 200, ease: ease.quadOut }, { at });
    return item;
  });

  // Beat 3: Clean exit before loop restart
  const exitAt = start + 3400;

  badge.el.run(easeTo, { to: { y: -24, opacity: 0 }, ms: 420, ease: ease.cubicIn }, { at: exitAt });
  bar.el.run(
    easeTo,
    { to: { scaleX: 0, opacity: 0 }, ms: 420, ease: ease.cubicIn },
    { at: exitAt + 80 },
  );
  dot.el.run(
    easeTo,
    { to: { scale: 0, opacity: 0 }, ms: 340, ease: ease.backIn },
    { at: exitAt + 40 },
  );

  letters.forEach((item, i) => {
    const at = exitAt + i * 45;
    item.el.run(
      easeTo,
      { to: { y: 40, scale: 0.85, opacity: 0 }, ms: 380, ease: ease.cubicIn },
      { at },
    );
  });

  pills.forEach((item, i) => {
    const at = exitAt + 60 + i * 50;
    item.el.run(easeTo, { to: { y: 28, opacity: 0 }, ms: 360, ease: ease.cubicIn }, { at });
  });

  scene.el.run(
    easeTo,
    { to: { scale: 0.96, opacity: 0 }, ms: 460, ease: ease.cubicIn },
    { at: exitAt + 180 },
  );

  // Detach all spawned nodes at the end of the cycle so the next loop starts fresh
  const cleanupAt = start + CYCLE_MS - 120;
  return {
    cleanupAt,
    cleanup() {
      badge.node.dataset.leaving = "true";
      bar.node.dataset.leaving = "true";
      dot.node.dataset.leaving = "true";
      badge.el.remove();
      bar.el.remove();
      dot.el.remove();
      letters.forEach((l) => {
        l.node.dataset.leaving = "true";
        l.el.remove();
      });
      pills.forEach((p) => {
        p.node.dataset.leaving = "true";
        p.el.remove();
      });
      scene.el.remove();
      stageRoot.replaceChildren();
    },
  };
}

function getOrCreateContainer(parent, className) {
  let el = parent.querySelector(`.${className}`);
  if (!el) {
    el = document.createElement("div");
    el.className = className;
    parent.append(el);
  }
  return el;
}

let currentStart = clock.now() + 120;
let current = playCycle(currentStart);
let cleaned = false;

function loop() {
  const now = clock.now();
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
