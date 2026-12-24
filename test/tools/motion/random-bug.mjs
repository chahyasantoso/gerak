import { ease, easeTo } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  const box = engine.element(node("box"), { x: 0 });
  return {
    go: () => {
      box.run(easeTo, { to: { x: 100 + Math.random() * 50 }, ms: 300, ease: ease.linear });
    },
  };
}
