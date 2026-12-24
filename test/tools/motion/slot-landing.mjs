import { ease, easeTo } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  let nextSlot = 0;
  return {
    add: (ms) => {
      const item = engine.element(node("item"), { x: 0 });
      const end = engine.time().current + ms;
      item.run(easeTo, { to: { x: 50 }, ms, ease: ease.linear });
      const stop = engine.cross(engine.time(), end, () => {
        stop();
        const slot = nextSlot;
        nextSlot += 1;
        item.run(easeTo, { to: { x: (slot + 1) * 100 }, ms: 200, ease: ease.linear });
      });
    },
  };
}
