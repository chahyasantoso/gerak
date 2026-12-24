import { ease, easeTo } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  let nextSlot = 0;
  return {
    add: (ms) => {
      const slot = nextSlot;
      nextSlot += 1;
      const item = engine.element(node("item"), { x: 0 });
      item.run(easeTo, { to: { x: (slot + 1) * 100 }, ms, ease: ease.linear });
    },
  };
}
