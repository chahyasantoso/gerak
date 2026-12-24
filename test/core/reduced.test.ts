import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import {
  createHand,
  follow,
  keyframes,
  kick,
  oscillate,
  snapTo,
  springTo,
  throwOut,
  glide,
} from "../../src/moves/index.ts";
import { bench, everyMs, track, travel, type Bench, type Node } from "./bench.ts";

const CARD: Node = { name: "card" };
const CHIP: Node = { name: "chip" };
const REST: Pose = { x: 0, y: 0, rotate: 0, opacity: 0 };

function step(made: Bench, until: number): void {
  for (let time = made.clock.now() + 1; time <= until; time += 1) made.clock.to(time);
}

function reducedBench(): Bench {
  const made = bench();
  made.engine.reduceMotion(true);
  return made;
}

/** The property at every ms from `from` to `until`. */
const way = (made: Bench, node: Node, name: string, from: number, until: number): number[] =>
  track(made, node, name, everyMs(from, until), REST);

describe("E116: with reduced motion only opacity changes over time", () => {
  it("shows the end of a move at once and still fades it in", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, REST);
    card.run(springTo, { to: { y: 40, opacity: 1 } });
    step(made, 2000);

    expect(way(made, CARD, "y", 1, 2000).every((y) => y === 40)).toBe(true);
    const opacity = way(made, CARD, "opacity", 1, 2000);
    expect(opacity[50]).toBeGreaterThan(0);
    expect(opacity[50]).toBeLessThan(0.9);
    expect(opacity.at(-1)).toBe(1);
  });

  it("goes at each run's own time, so a stagger still comes one by one", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, REST);
    card.run(springTo, { to: { x: 10 } }, { at: 300 });
    step(made, 400);
    expect(card.pose().x).toBe(10);
    expect(way(made, CARD, "x", 1, 299).every((x) => x === 0)).toBe(true);
  });

  it("holds a move that never ends, and lets the page rest", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, REST);
    card.run(oscillate, { by: { rotate: 9 }, ms: 500 });
    step(made, 50);
    const flushes = made.writer.flushes.length;
    step(made, 900);
    expect(card.pose().rotate).toBe(0);
    expect(made.writer.flushes.length).toBe(flushes);
    expect(card.runs()).toMatchObject([{ state: "running" }]);
  });

  it("takes a kick to where it settles and a keyframed move to its last stop", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, REST);
    card.run(kick, { speed: { x: 900 } });
    card.run(
      keyframes,
      {
        stops: [
          { at: 0, to: { y: 0 } },
          { at: 400, to: { y: 80 } },
          { at: 700, to: { y: 12 } },
        ],
      },
      { lane: "beat" },
    );
    step(made, 1000);
    expect(travel(way(made, CARD, "x", 1, 1000))).toBe(0);
    expect(way(made, CARD, "y", 1, 1000).every((y) => y === 12)).toBe(true);
  });

  it("fades an exit away where it is, and takes one that only travels out at once", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, { ...REST, opacity: 1 });
    const chip = made.engine.element(CHIP, { x: 5 });
    step(made, 10);
    card.remove(throwOut, { vx: 400, vy: -900, ms: 300 });
    chip.remove(springTo, { to: { x: 500 } });
    step(made, 160);
    expect(card.pose()).toMatchObject({ x: 0, y: 0 });
    expect(card.pose().opacity).toBeCloseTo(0.5, 1);
    expect(made.writer.detached).toMatchObject([{ node: CHIP }]);
    step(made, 400);
    expect(made.writer.detached.map(({ node }) => node)).toEqual([CHIP, CARD]);
    expect(way(made, CHIP, "x", 1, 400).every((x) => x === 5)).toBe(true);
  });

  it("lets go of a lane at once, except what it did to opacity", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, { ...REST, opacity: 1 });
    card.lane("hover", { mode: "replace" });
    card.run(springTo, { to: { y: -8, opacity: 0.5 } }, { lane: "hover" });
    step(made, 2000);
    card.release("hover", { ms: 200 });
    step(made, 2100);
    expect(card.pose().y).toBe(0);
    expect(card.pose().opacity).toBeCloseTo(0.75, 6);
    step(made, 2300);
    expect(card.pose().opacity).toBe(1);
  });

  it("follows the visitor's hand, and lands where the throw would", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, { x: 0, y: 0 });
    const hand = createHand(made.engine, card);
    step(made, 100);
    hand.grab();
    for (let i = 1; i <= 100; i += 1) {
      hand.move(i, 0);
      step(made, 100 + i);
      expect(card.pose().x).toBe(i);
    }
    hand.drop(snapTo, { stops: { x: [0, 300], y: [0] } });
    step(made, 201);
    expect(card.pose()).toEqual({ x: 300, y: 0 });
    step(made, 210);
    hand.grab();
    hand.move(-20, 30);
    hand.drop();
    step(made, 211);
    expect(card.pose()).toEqual({ x: 0, y: 0 });
  });

  it("gives no speed to a jump, so a throw right after one lands where it was", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, REST);
    step(made, 100);
    card.run(springTo, { to: { x: 100 } });
    card.run(glide, { props: ["x"] });
    step(made, 101);
    expect(card.pose().x).toBe(100);
    card.lane("over", { mode: "replace" });
    card.run(springTo, { to: { x: 400 } }, { lane: "over" });
    step(made, 200);
    card.release("over", { ms: 300 });
    card.run(glide, { props: ["x"] }, { lane: "third" });
    step(made, 201);
    expect(card.pose().x).toBe(100);
  });

  it("lets go of a follower when it is turned off long after the follow began", () => {
    const made = bench();
    const card = made.engine.element(CARD, REST);
    const chip = made.engine.element(CHIP, REST);
    chip.run(follow, { target: card, offset: { x: 5 } });
    step(made, 1000);
    made.engine.reduceMotion(true);
    step(made, 2000);
    made.engine.reduceMotion(false);
    card.run(springTo, { to: { x: 100 } });
    step(made, 2050);
    expect(chip.pose().x).toBeCloseTo((card.pose().x ?? 0) + 5, 9);
    expect(card.pose().x).toBeLessThan(90);
  });

  it("puts a follower on its target at once, wherever that goes", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, REST);
    const chip = made.engine.element(CHIP, { x: 0, y: 0 });
    const badge = made.engine.derive({ name: "badge" }, [card], (c) => ({ x: (c.x ?? 0) + 1 }));
    chip.run(follow, { target: card, offset: { x: 7 } });
    step(made, 20);
    card.run(springTo, { to: { x: 50 } });
    step(made, 21);
    expect(chip.pose().x).toBe(57);
    expect(badge.pose().x).toBe(51);
    const flushes = made.writer.flushes.length;
    step(made, 500);
    expect(made.writer.flushes.length).toBe(flushes);
  });

  it("lands a smoothed value at once", () => {
    const made = reducedBench();
    const pointer = made.engine.value(0);
    const smoothed = made.engine.smooth(pointer);
    step(made, 10);
    pointer.set(5);
    expect(smoothed.current).toBe(5);
  });

  it("plays a run that asks for it, and carries its speed on", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, REST);
    card.run(springTo, { to: { x: 100 } }, { reduced: "play" });
    step(made, 120);
    const at = card.pose().x ?? 0;
    expect(at).toBeGreaterThan(5);
    expect(at).toBeLessThan(95);
    card.run(springTo, { to: { x: 0 } }, { reduced: "play" });
    step(made, 125);
    expect(card.pose().x).toBeGreaterThan(at);
  });

  it("marks the jumps as cuts, and nothing that did not move", () => {
    const made = reducedBench();
    const card = made.engine.element(CARD, REST);
    const chip = made.engine.element(CHIP, { x: 0 });
    made.engine.derive({ name: "badge" }, [card], (c) => ({ x: c.x ?? 0 }));
    step(made, 10);
    card.run(springTo, { to: { x: 50 } });
    chip.run(springTo, { to: { x: 0 } });
    step(made, 400);
    expect(made.writer.cuts.map(({ node, time }) => [node.name, time])).toEqual([
      ["card", 11],
      ["badge", 11],
    ]);
  });
});

describe("E116: turning reduced motion on and off while things move", () => {
  function moving() {
    const made = bench();
    const card = made.engine.element(CARD, REST);
    const chip = made.engine.element(CHIP, REST);
    card.run(springTo, { to: { x: 100, opacity: 1 } });
    chip.run(oscillate, { by: { rotate: 30 }, ms: 1000 });
    return { made, card, chip };
  }

  it("ends what ends and holds what does not, from the next frame", () => {
    const { made, card, chip } = moving();
    step(made, 100);
    const [opacity, rotate] = [card.pose().opacity ?? 0, chip.pose().rotate];
    made.engine.reduceMotion(true);
    expect(made.engine.motionReduced()).toBe(true);
    step(made, 101);
    expect(card.pose().x).toBe(100);
    expect(card.pose().opacity).toBeGreaterThan(opacity);
    expect(card.pose().opacity).toBeLessThan(opacity + 0.05);
    step(made, 700);
    expect(chip.pose().rotate).toBe(rotate);
  });

  it("goes on from where it was held, and leaves what has ended where it is", () => {
    const { made, card, chip } = moving();
    step(made, 100);
    made.engine.reduceMotion(true);
    step(made, 700);
    const rotate = chip.pose().rotate ?? 0;
    made.engine.reduceMotion(false);
    expect(chip.pose().rotate).toBe(rotate);
    step(made, 750);
    expect(chip.pose().rotate).toBeCloseTo(30 * Math.sin(2 * Math.PI * 0.15), 9);
    expect(card.pose()).toMatchObject({ x: 100 });
    card.run(springTo, { to: { x: 0 } });
    step(made, 800);
    expect(card.pose().x).toBeGreaterThan(20);
  });

  it("is a call: it is recorded once, and turning it to what it is does nothing", () => {
    const made = bench();
    const calls: string[] = [];
    made.engine.onCall((call) => calls.push(call.kind));
    made.engine.reduceMotion(false);
    made.engine.reduceMotion(true);
    made.engine.reduceMotion(true);
    expect(calls).toEqual(["reduceMotion"]);
  });
});
