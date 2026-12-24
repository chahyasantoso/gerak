import { createEngine } from "gerak";
import {
  createDomWriter,
  createFrameClock,
  createFrameRecorder,
  drag,
  obeyReducedMotion,
  showFrames,
} from "gerak/dom";
import { seeded } from "gerak/moves";
import motion from "./motion.js";
import { MENU, QUEUE, snack } from "./snacks.js";

const by = (id) => document.getElementById(id);
const random = seeded(24);

/** The page's clock, which can run slower. */
function slowable(clock) {
  let rate = 1;
  let from = clock.now();
  let shown = from;
  const now = () => shown + (clock.now() - from) * rate;
  return {
    clock: { now, schedule: (tick) => clock.schedule(tick) },
    setRate: (next) => {
      shown = now();
      from = clock.now();
      rate = next;
    },
  };
}

/** The toy in the middle of the screen. */
function toyInView() {
  const middle = innerHeight / 2;
  const toys = [...document.querySelectorAll(".toy")];
  return toys.find((toy) => toy.getBoundingClientRect().bottom > middle)?.id ?? "end";
}

const time = slowable(createFrameClock());
const recorder = createFrameRecorder(time.clock, { part: toyInView });
recorder.stop();
const engine = createEngine({ clock: recorder.clock, writer: createDomWriter() });
obeyReducedMotion(engine);

for (const [i, { name, price, kind }] of MENU.entries()) {
  const card = document.createElement("article");
  card.id = `card-${i}`;
  card.append(snack(kind), Object.assign(document.createElement("h3"), { textContent: name }));
  card.append(Object.assign(document.createElement("p"), { textContent: price }));
  by("deck").append(card);
}
for (let i = 0; i < 12; i += 1) {
  const spoke = document.createElement("div");
  spoke.style.rotate = `${i * 30}deg`;
  spoke.append(Object.assign(document.createElement("i"), { id: `flame-${i}` }));
  by("burner").append(spoke);
}
for (const [i, { who, what }] of QUEUE.entries()) {
  const row = document.createElement("li");
  row.id = `row-${i}`;
  row.tabIndex = 0;
  row.append(Object.assign(document.createElement("b"), { textContent: who }), ` ${what}`);
  by("queue").append(row);
}

const pieces = [];
/** The node a name of the motion shows as; one that only carries numbers has none on the page. */
function node(name) {
  if (name !== "piece") return by(name) ?? document.createElement("i");
  const piece = document.createElement("div");
  piece.id = `piece-${pieces.length}`;
  piece.className = "piece";
  piece.append(snack(["bola", "cabe", "pisang", "tahu"][pieces.length % 4]));
  pieces.push(piece);
  by("stage").append(piece);
  return piece;
}

const { resize, ...move } = motion({ engine, node });

const fit = () => resize(by("stage").clientWidth, by("stage").clientHeight);
new ResizeObserver(fit).observe(by("stage"));
fit();

// Throw
function addPiece() {
  const { clientWidth: w, clientHeight: h } = by("stage");
  const i = move.addPiece((random() - 0.5) * w * 0.7, (random() < 0.5 ? -1 : 1) * h * 0.3);
  drag(
    pieces[i],
    {
      grab: () => move.grabPiece(i),
      move: (dx, dy) => move.movePiece(dx, dy, i),
      drop: () => move.dropPiece(i),
    },
    { hold: 0 },
  );
}
for (let i = 0; i < 3; i += 1) addPiece();
by("more").addEventListener("click", () => {
  addPiece();
  by("more").disabled = pieces.length >= 8;
});
let next = 0;
by("toss").addEventListener("click", () => {
  const i = next % pieces.length;
  next += 1;
  const angle = random() * Math.PI * 2;
  move.grabPiece(i);
  // A flick of the hand, over three frames.
  const flick = (frame) => {
    move.movePiece(Math.cos(angle) * frame * 24, Math.sin(angle) * frame * 24, i);
    if (frame < 3) requestAnimationFrame(() => flick(frame + 1));
    else move.dropPiece(i);
  };
  requestAnimationFrame(() => flick(1));
});

// Swipe
const showCard = (i) => {
  by("which").textContent = `${i + 1} of ${MENU.length}`;
  by("previous").disabled = i === 0;
  by("next").disabled = i === MENU.length - 1;
};
showCard(0);
drag(
  by("deck"),
  { grab: move.grabStrip, move: move.moveStrip, drop: () => showCard(move.dropStrip()) },
  { axis: "x" },
);
by("previous").addEventListener("click", () => showCard(move.stepCard(-1)));
by("next").addEventListener("click", () => showCard(move.stepCard(1)));

// Turn
let turned = 0;
let last = 0;
let centre = { x: 0, y: 0 };
const angle = ({ x, y }) => (Math.atan2(y - centre.y, x - centre.x) * 180) / Math.PI;
drag(
  by("knob"),
  {
    grab: (at) => {
      const box = by("knob").parentElement.getBoundingClientRect();
      centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      turned = 0;
      last = angle(at);
      move.grabKnob();
    },
    move: (_dx, _dy, at) => {
      const now = angle(at);
      turned += ((now - last + 540) % 360) - 180;
      last = now;
      move.turnKnob(turned);
    },
    drop: move.dropKnob,
  },
  { hold: 0 },
);
for (const button of document.querySelectorAll("[data-heat]"))
  button.addEventListener("click", () => move.setKnob(Number(button.dataset.heat)));

// Sort
const rows = QUEUE.map((_, i) => by(`row-${i}`));
/** Puts the list in the order it shows, for whoever reads it by ear or by Tab. */
const relist = (order) => {
  const focused = document.activeElement;
  by("queue").append(...order.map((i) => rows[i]));
  if (rows.includes(focused)) focused.focus();
};
rows.forEach((row, i) => {
  drag(row, {
    grab: () => {
      row.classList.add("held");
      move.grabRow(i);
    },
    move: (_dx, dy) => move.moveRow(dy, i),
    drop: () => {
      row.classList.remove("held");
      relist(move.dropRow(i));
    },
  });
  row.addEventListener("keydown", (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    relist(move.stepRow(i, step));
  });
});

// Switches
const showSheet = (open) => {
  by("grip").setAttribute("aria-expanded", String(open));
  by("switches").inert = !open;
};
showSheet(false);
drag(
  by("grip"),
  {
    grab: move.grabSheet,
    move: (_dx, dy) => move.moveSheet(dy),
    drop: () => showSheet(move.dropSheet()),
  },
  { axis: "y" },
);
by("grip").addEventListener("click", () => showSheet(move.toggleSheet()));
by("less").checked = engine.motionReduced();
by("less").addEventListener("change", () => engine.reduceMotion(by("less").checked));
by("slow").addEventListener("change", () => time.setRate(by("slow").checked ? 0.2 : 1));
let hideFrames;
by("frames").addEventListener("change", () => {
  if (by("frames").checked) {
    recorder.start();
    hideFrames = showFrames(recorder);
  } else {
    recorder.stop();
    hideFrames?.();
  }
});
by("forget").addEventListener("click", () => recorder.clear());
