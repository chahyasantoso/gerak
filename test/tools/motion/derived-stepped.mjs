import { ease, easeTo, oscillate, stepped } from "../../../src/moves/index.ts";

export default function motion({ engine, node }) {
  const base8 = engine.element(node("base8"), { x: 0, y: 0 });
  const base12 = engine.element(node("base12"), { x: 0, y: 0 });
  const child = engine.derive(node("child"), [base8], (p) => ({
    x: p.x ?? 0,
    y: (p.y ?? 0) + 10,
  }));
  const grand = engine.derive(node("grand"), [child], (p) => ({
    x: p.x ?? 0,
    y: (p.y ?? 0) + 20,
  }));
  const mixed = engine.derive(node("mixed"), [base8, base12], (p8, p12) => ({
    x: (p8.x ?? 0) + (p12.x ?? 0),
    y: (p8.y ?? 0) + (p12.y ?? 0),
  }));
  const smooth = engine.element(node("smooth"), { x: 0 });
  const flip = engine.derive(node("flip"), [smooth], (p) => ({ x: (p.x ?? 0) > 50 ? 100 : 0 }));
  const switcher = engine.element(node("switcher"), { x: 0 });
  const follow = engine.derive(node("follow"), [switcher], (p) => ({ x: (p.x ?? 0) * 2 }));
  const pair = engine.derive(node("pair"), [base8, base12, smooth], (a, b, c) => ({
    x: (b.x ?? 0) + (c.x ?? 0),
    y: a.y ?? 0,
  }));
  return {
    start8: () => {
      base8.run(stepped(oscillate, { fps: 8 }), { by: { y: 40 }, ms: 1000 });
    },
    startBoth: () => {
      base8.run(stepped(oscillate, { fps: 8 }), { by: { y: 40 }, ms: 1000 });
      base12.run(stepped(oscillate, { fps: 12 }), { by: { x: 40 }, ms: 1000 });
    },
    flipSmooth: () => {
      smooth.run(easeTo, { to: { x: 100 }, ms: 1000, ease: ease.linear });
    },
    switchInput: () => {
      switcher.run(easeTo, { to: { x: 100 }, ms: 1, ease: ease.linear });
    },
    pairRun: () => {
      base8.run(stepped(oscillate, { fps: 8 }), { by: { y: 40 }, ms: 1000 });
      base12.run(stepped(oscillate, { fps: 12 }), { by: { x: 40 }, ms: 1000 });
      smooth.run(easeTo, { to: { x: 100 }, ms: 1000, ease: ease.linear });
    },
    offGridJumpChild: () => {
      child.lane("jolt", { mode: "replace", order: 2 });
      child.run(easeTo, { to: { y: 200 }, ms: 1, ease: ease.linear }, { lane: "jolt" });
    },
  };
}
