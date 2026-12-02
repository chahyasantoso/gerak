import { oscillate, springTo } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  const box = engine.element(node("box"), { x: 0 });
  const dot = engine.element(node("dot"), { x: 0 });
  return {
    start: () => {
      box.run(oscillate, { by: { x: 20 }, ms: 500 });
    },
    nudge: () => {
      dot.run(springTo, { to: { x: 10 } });
    },
  };
}
