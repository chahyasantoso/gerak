import { createEngine } from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";
import { arc, seeded, springTo, throwOut } from "gerak/moves";

const clock = createFrameClock();
const engine = createEngine({ clock, writer: createDomWriter() });
const random = seeded(2026);
const FLAVOURS = ["chocolate", "oat", "ginger", "matcha"];
const MAX = 6;
const GAP = 58;

const base = document.getElementById("base");
const lid = engine.element(document.getElementById("lid"), { rotate: -100 });
const jar = [];
let sealed = false;
let serial = 0;

/** Where cookie `index` of `count` sits: rows of three from the floor up, each row centred. */
function slot(index, count) {
  const row = Math.floor(index / 3);
  const inRow = Math.min(3, count - row * 3);
  const column = index % 3;
  return { x: (column - (inRow - 1) / 2) * GAP, y: -row * GAP };
}

function settle() {
  jar.forEach((cookie, index) => {
    if (!cookie.arriving) cookie.el.run(springTo, { to: slot(index, jar.length) });
  });
}

function add() {
  if (sealed || jar.length >= MAX) return;
  serial += 1;
  const node = document.createElement("div");
  node.className = `cookie ${FLAVOURS[Math.floor(random() * FLAVOURS.length)]}`;
  node.dataset.cookie = String(serial);
  base.append(node);
  const el = engine.element(node, { x: 0, y: -330, rotate: -50 });
  const cookie = { el, node, arriving: true };
  jar.push(cookie);
  const target = slot(jar.length - 1, jar.length);
  el.run(arc, { to: { ...target, rotate: 0 }, ms: 650, height: 70 });
  settle();
  cookie.arriving = false;
}

function burst(node) {
  const box = node.getBoundingClientRect();
  const floor = base.getBoundingClientRect();
  const x = box.left + box.width / 2 - floor.left;
  const y = box.top + box.height / 2 - floor.top;
  for (let i = 0; i < 7; i += 1) {
    const crumb = document.createElement("div");
    crumb.className = "crumb";
    base.append(crumb);
    const angle = random() * Math.PI * 2;
    const speed = 120 + random() * 220;
    engine.element(crumb, { x, y, rotate: random() * 90, opacity: 1 }).remove(throwOut, {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 200,
      gravity: 900,
      spin: (random() - 0.5) * 720,
      ms: 550,
    });
  }
}

function remove() {
  if (sealed) return;
  const cookie = jar.pop();
  if (cookie === undefined) return;
  cookie.node.setAttribute("data-leaving", "");
  burst(cookie.node);
  const side = random() < 0.5 ? -1 : 1;
  cookie.el.remove(throwOut, {
    vx: side * 260,
    vy: -760,
    gravity: 1900,
    spin: side * 420,
    ms: 750,
  });
  settle();
}

function seal() {
  sealed = !sealed;
  lid.run(springTo, { to: { rotate: sealed ? 0 : -100 }, stiffness: 260, damping: 14 });
}

document.getElementById("add").addEventListener("click", add);
document.getElementById("remove").addEventListener("click", remove);
document.getElementById("seal").addEventListener("click", seal);
