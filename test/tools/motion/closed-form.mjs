import { ease, easeTo } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  const first = engine.element(node("box"), { x: 0 });
  engine.element(node("box"), { x: 10 });
  return {
    go: () => {
      first.run(easeTo, { to: { x: 100 }, ms: 1000, ease: ease.linear });
    },
  };
}
