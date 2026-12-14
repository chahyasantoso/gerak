import { kick } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  const pill = engine.element(node("pill"), { x: 0, y: 0 });
  pill.lane("tap", { mode: "add" });
  return {
    tap: () => {
      pill.run(kick, { speed: { scale: 2.4 } }, { lane: "tap" });
    },
  };
}
