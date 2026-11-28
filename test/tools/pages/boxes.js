import { createEngine } from "/dist/core/index.js";
import { createDomWriter, createFrameClock } from "/dist/dom/index.js";
import { springTo } from "/dist/moves/index.js";

// A row of boxes: Add springs a new box into the next slot, Shift moves every box one slot right.
// With `jumpy`, Shift also sets the new place at once, behind the engine's back, and each box
// lands a random few px off.
export function start({ jumpy }) {
  const engine = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
  const stage = document.getElementById("stage");
  const boxes = [];
  let shift = 0;
  const place = (index) => ({ x: 60 * (index + shift), y: 0 });
  document.getElementById("add").addEventListener("click", () => {
    const node = document.createElement("div");
    node.className = "box";
    node.dataset.box = String(boxes.length + 1);
    stage.append(node);
    const el = engine.element(node, { x: 0, y: 120 });
    el.run(springTo, { to: place(boxes.length) });
    boxes.push(el);
  });
  document.getElementById("shift").addEventListener("click", () => {
    shift += 1;
    boxes.forEach((el, index) => {
      if (jumpy) {
        el.node.style.transform = `translate(${place(index).x}px, 0px)`;
        el.run(springTo, { to: { x: place(index).x + Math.random() * 4, y: 0 } });
      } else el.run(springTo, { to: place(index) });
    });
  });
}
