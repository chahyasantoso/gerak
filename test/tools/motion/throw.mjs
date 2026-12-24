import { createHand, glide, oscillate } from "../../../src/moves/index.ts";

/** A card to throw, which slides on as far as it was thrown, beside a lamp that never rests. */
export default ({ engine, node }) => {
  const card = engine.element(node("card"), { x: 0 });
  engine.element(node("lamp"), { y: 0 }).run(oscillate, { by: { y: 5 }, ms: 900 });
  const hand = createHand(engine, card, { axis: "x" });
  return {
    grab: hand.grab,
    move: (dx) => hand.move(dx, 0),
    drop: () => hand.drop(glide, { props: ["x"] }),
  };
};
