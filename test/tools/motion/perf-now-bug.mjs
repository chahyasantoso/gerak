import { ease, easeTo } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  const box = engine.element(node("box"), { x: 0 });
  return {
    go: () => {
      box.run(easeTo, { to: { x: (performance.now() * 100) % 1000 }, ms: 300, ease: ease.linear });
    },
  };
}
