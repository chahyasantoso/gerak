import { createEngine } from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";
import { arc, ease, easeTo, kick, springTo } from "gerak/moves";

const clock = createFrameClock();
const engine = createEngine({ clock, writer: createDomWriter() });

/** The piece: every run is made now, at the time it starts, measured from `start`. */
function play(start) {
  const title = document.getElementById("title");
  [..."gerak"].forEach((char, i) => {
    const node = document.createElement("span");
    node.className = "letter";
    node.textContent = char;
    node.dataset.part = `letter-${i}`;
    title.append(node);
    const letter = engine.element(node, { y: -160, rotate: -24, opacity: 0 });
    const at = start + i * 90;
    letter.run(arc, { to: { y: 0, rotate: 0 }, ms: 620, height: 40 }, { at });
    letter.run(easeTo, { to: { opacity: 1 }, ms: 260, ease: ease.quadOut }, { at });
    letter.run(kick, { speed: { rotate: 160 } }, { lane: "settle", at: at + 620 });
  });

  const bar = engine.element(document.getElementById("bar"), { scaleX: 0 });
  bar.run(easeTo, { to: { scaleX: 1 }, ms: 520, ease: ease.cubicOut }, { at: start + 760 });

  const dot = engine.element(document.getElementById("dot"), { x: -320, opacity: 0 });
  dot.run(springTo, { to: { x: 0 }, stiffness: 120, damping: 16 }, { at: start + 900 });
  dot.run(easeTo, { to: { opacity: 1 }, ms: 200 }, { at: start + 900 });
  dot.run(
    kick,
    { speed: { y: -520 }, stiffness: 200, damping: 9 },
    { lane: "hop", at: start + 1700 },
  );
}

play(clock.now() + 200);
