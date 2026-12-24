import { follow, oscillate, springTo } from "../../../src/moves/index.ts";

/** Every way to move: by the clock, by a value, after another element, and by its own hand past the engine. */
export default ({ engine, node }) => {
  const card = engine.element(node("card"), { x: 0, opacity: 0 });
  const tail = engine.element(node("tail"), { x: 0, y: 0 });
  const bobber = engine.element(node("bobber"), { y: 0 });
  const spinner = engine.element(node("spinner"), { rotate: 0 });
  const strip = engine.element(node("strip"), { x: 0 });
  const drifter = engine.element(node("drifter"), { x: 0 });
  const leaper = engine.element(node("leaper"), { x: 0 });
  const dial = engine.element(node("dial"), { rotate: 0 });
  const progress = engine.value(0);
  tail.run(follow, { target: card });
  strip.run((n) => ({ x: n * 200 }), {}, { time: progress });
  leaper.run((n) => ({ x: n > 1.2 ? 500 : n }), {}, { time: progress });
  return {
    go: () => {
      card.run(springTo, { to: { x: 120, opacity: 1 } });
      bobber.run(oscillate, { by: { y: 8 }, ms: 900 });
      spinner.run(springTo, { to: { rotate: 90 } }, { reduced: "play" });
    },
    scroll: (n) => progress.set(n),
    drift: () =>
      drifter.run((t, start, params, world) => ({ x: world.poseOf(card, start.at + t).x + t }), {}),
    face: (rotate) => dial.run(springTo, { to: { rotate }, wrap: { rotate: 360 } }),
  };
};
