import { ease, easeTo, oscillate, stepped } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  const kite = engine.element(node("kite"), { x: 0, y: 0 });
  return {
    start: () => {
      kite.run(stepped(oscillate, { fps: 8 }), { by: { y: 40 }, ms: 1000 });
    },
    offGridJumpY: () => {
      kite.run(easeTo, { to: { y: 200 }, ms: 1, ease: ease.linear }, { lane: "jolt" });
    },
    gridJumpX: () => {
      kite.run(easeTo, { to: { x: 200 }, ms: 1, ease: ease.linear }, { lane: "xJolt" });
    },
  };
}
