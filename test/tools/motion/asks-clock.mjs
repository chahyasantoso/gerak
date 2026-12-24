import { ease, easeTo } from "../../../src/moves/index.ts";

export default function motion({ engine, clock, node }) {
  const box = engine.element(node("box"), { x: 0 });
  return {
    go: () => {
      box.run(easeTo, { to: { x: 100 }, ms: 300, ease: ease.linear }, { at: clock.now() + 50 });
    },
  };
}
