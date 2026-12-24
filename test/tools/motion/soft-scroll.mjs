import { ease, easeTo } from "../../../src/moves/index.ts";

/** A card that takes a few frames to get where the scroll says. */
export default function motion({ engine, node }) {
  const card = engine.element(node("card"), { x: 0 });
  return {
    scroll: (at) => {
      card.run(easeTo, { to: { x: at * 1000 }, ms: 20, ease: ease.linear });
    },
  };
}
