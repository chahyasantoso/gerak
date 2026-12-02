import { easeTo, linear } from "../../../src/moves/index.ts";

export default function motion({ engine, clock, node }) {
  let nextSlot = 0;
  return {
    add: (ms) => {
      const item = engine.element(node("item"), { x: 0 });
      const end = clock.now() + ms;
      item.run(easeTo, { to: { x: 50 }, ms, ease: linear });
      const wait = () => {
        if (clock.now() >= end) {
          const slot = nextSlot;
          nextSlot += 1;
          item.run(easeTo, { to: { x: (slot + 1) * 100 }, ms: 200, ease: linear });
        } else {
          clock.schedule(wait);
        }
      };
      clock.schedule(wait);
    },
  };
}
