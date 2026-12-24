import { ease, easeTo } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  const hidden = engine.element(node("hidden"), { x: 0, opacity: 0 });
  const visible = engine.element(node("visible"), { x: 0, opacity: 1 });
  const stepped = engine.element(node("stepped"), { z: 0 });
  const spinner = engine.element(node("spinner"), { rotate: 175 });
  return {
    hiddenSnap: () => {
      hidden.run(easeTo, { to: { x: 500 }, ms: 1, ease: ease.linear });
    },
    visibleSnap: () => {
      visible.run(easeTo, { to: { x: 500 }, ms: 1, ease: ease.linear });
    },
    stepSnap: () => {
      stepped.run(easeTo, { to: { z: 10 }, ms: 1, ease: ease.linear });
    },
    wrapRotate: () => {
      spinner.run(easeTo, { to: { rotate: 185 }, ms: 200, ease: ease.linear });
    },
    snapRotate: () => {
      spinner.run(easeTo, { to: { rotate: 275 }, ms: 1, ease: ease.linear });
    },
  };
}
