import { describe, expect, it } from "vitest";
import type { Move, Pose, Start, World } from "../../src/core/index.ts";
import {
  carry,
  createHand,
  ease,
  easeTo,
  glide,
  landing,
  oscillate,
  rubberBand,
  snapTo,
  springFeel,
  springTo,
  unband,
} from "../../src/moves/index.ts";
import { bench, everyMs, largestSpeedStep, largestStep, read } from "../core/bench.ts";

const NO_WORLD: World = {
  poseOf: () => {
    throw new Error("these moves read no other element");
  },
};
const CARD = { name: "card" };

function start(pose: Pose, speed: Pose = {}): Start {
  return { at: 0, pose, speed, mode: "replace" };
}

function at<P>(move: Move<P>, t: number, from: Start, params: P): Pose {
  const pose = move(t, from, params, NO_WORLD);
  if (pose === null) throw new Error(`the move returned null at ${t}`);
  return pose;
}

function speedAt<P>(move: Move<P>, t: number, from: Start, params: P, name: string): number {
  const now = at(move, t, from, params)[name] ?? 0;
  return ((at(move, t + 0.01, from, params)[name] ?? 0) - now) * 100000;
}

/** The last pose the move gives, and that it stays null after it. */
function endOf<P>(move: Move<P>, from: Start, params: P): Pose {
  let t = 0;
  while (move(t + 1, from, params, NO_WORLD) !== null) t += 1;
  for (const later of [2, 11, 1000]) expect(move(t + later, from, params, NO_WORLD)).toBeNull();
  return at(move, t, from, params);
}

describe("glide", () => {
  it("leaves at the speed it had, slows, and lands where landing says", () => {
    const from = start({ x: 40, y: -10 }, { x: 900, y: -300 });

    expect(at(glide, 0, from, {})).toEqual({ x: 40, y: -10 });
    expect(speedAt(glide, 0, from, {}, "x")).toBeCloseTo(900, 0);
    expect(speedAt(glide, 325, from, {}, "x")).toBeCloseTo(900 / Math.E, 0);
    expect(endOf(glide, from, {})).toEqual({ x: landing(40, 900), y: landing(-10, -300) });
  });

  it("goes further with more slowing", () => {
    const from = start({ x: 0 }, { x: 1000 });
    expect(endOf(glide, from, { props: ["x"], slowing: 500 })).toEqual({ x: 500 });
  });

  it("runs past an edge without a break in its speed and lands on the edge exactly", () => {
    const from = start({ x: 0 }, { x: 2000 });
    const params = { props: ["x"], max: { x: 300 } };
    const way = everyMs(0, 1200).map((t) => at(glide, t, from, params).x ?? 0);

    expect(Math.max(...way)).toBeGreaterThan(310);
    expect(largestStep(way)).toBeLessThan(2.01);
    expect(largestSpeedStep(way)).toBeLessThan(0.06);
    expect(endOf(glide, from, params)).toEqual({ x: 300 });
  });

  it.each([
    { from: 340, speed: 0 },
    { from: 340, speed: -500 },
    { from: 300, speed: 800 },
  ])("springs back from $from at $speed to the edge it is past", ({ from, speed }) => {
    const params = { props: ["x"], min: { x: 0 }, max: { x: 300 } };
    const begun = start({ x: from }, { x: speed });
    expect(speedAt(glide, 0, begun, params, "x")).toBeCloseTo(speed, -1);
    expect(endOf(glide, begun, params)).toEqual({ x: 300 });
  });

  it("ends at once for something let go at rest inside its edges", () => {
    const still = start({ x: 5, y: 5 });
    expect(at(glide, 0, still, { max: { x: 10 } })).toEqual({ x: 5, y: 5 });
    expect(glide(1, still, { max: { x: 10 } }, NO_WORLD)).toBeNull();
  });

  it("refuses edges that cross and a slowing that is not a time", () => {
    const from = start({ x: 0 });
    expect(() => glide(0, from, { min: { x: 5 }, max: { x: 1 } }, NO_WORLD)).toThrow(/min/);
    expect(() => glide(0, from, { slowing: 0 }, NO_WORLD)).toThrow(/slowing/);
  });
});

describe("snapTo", () => {
  const params = { stops: { x: [0, 300, 600] } };

  it("takes the closest stop after a slow drop, and the next one after a flick", () => {
    expect(endOf(snapTo, start({ x: 120 }, { x: 0 }), params)).toEqual({ x: 0 });
    expect(endOf(snapTo, start({ x: 120 }, { x: 400 }), params)).toEqual({ x: 300 });
    expect(endOf(snapTo, start({ x: 120 }, { x: 1400 }), params)).toEqual({ x: 600 });
    expect(endOf(snapTo, start({ x: 290 }, { x: -700 }), params)).toEqual({ x: 0 });
  });

  it("starts at the speed it had", () => {
    expect(speedAt(snapTo, 0, start({ x: 120 }, { x: 400 }), params, "x")).toBeCloseTo(400, -1);
  });

  it("refuses a key without stops", () => {
    expect(() => snapTo(0, start({ x: 0 }), { stops: { x: [] } }, NO_WORLD)).toThrow(/no stops/);
  });
});

describe("wrap", () => {
  it.each([
    { from: 350, to: 10, lands: 370 },
    { from: 10, to: 350, lands: -10 },
    { from: 725, to: 0, lands: 720 },
  ])("takes the short way from $from to $to", ({ from, to, lands }) => {
    const params = { to: { rotate: to, x: 5 }, wrap: { rotate: 360 } };
    const begun = start({ rotate: from, x: 400 });
    expect(endOf(springTo, begun, params)).toEqual({ rotate: lands, x: 5 });
    expect(endOf(easeTo, begun, { ...params, ms: 200 })).toEqual({ rotate: lands, x: 5 });
  });

  it("refuses a turn that is not above 0", () => {
    const params = { to: { rotate: 0 }, wrap: { rotate: 0 } };
    expect(() => springTo(0, start({ rotate: 0 }), params, NO_WORLD)).toThrow(/wrap/);
  });
});

describe("rubberBand", () => {
  const band = { min: 0, max: 100, give: 60 };

  it("follows inside, and less and less past an edge", () => {
    expect(rubberBand(50, band)).toBe(50);
    expect(rubberBand(110, band)).toBeCloseTo(105, 0);
    expect(rubberBand(1e9, band)).toBeCloseTo(160, 3);
    expect(rubberBand(-1e9, band)).toBeCloseTo(-60, 3);
  });

  it("is undone by unband", () => {
    for (const pulled of [-400, -20, 0, 33, 100, 101, 900])
      expect(unband(rubberBand(pulled, band), band)).toBeCloseTo(pulled, 6);
    expect(Number.isFinite(unband(500, band))).toBe(true);
  });
});

describe("carry", () => {
  it("adds the value to where the key was, scaled", () => {
    expect(at(carry, 0, start({ x: 40 }), { prop: "x" })).toEqual({ x: 40 });
    expect(at(carry, 10, start({ x: 40 }), { prop: "x", scale: -2 })).toEqual({ x: 20 });
    expect(at(carry, 10, start({ x: 40 }), { prop: "x", from: 0 })).toEqual({ x: 10 });
  });

  it("goes on from a stretch, and from beyond it, without a jump", () => {
    const band = { max: 100, give: 60 };
    for (const from of [130, 300])
      expect(at(carry, 0, start({ x: from }), { prop: "x", band })).toEqual({ x: from });
    expect(at(carry, -500, start({ x: 130 }), { prop: "x", band }).x).toBeLessThan(0);
  });
});

describe("springFeel", () => {
  it("gives a spring that is there by its time, with no ring at bounce 0", () => {
    const params = { to: { x: 100 }, ...springFeel(400) };
    const way = everyMs(0, 400).map((t) => at(springTo, t, start({ x: 0 }), params).x ?? 0);
    expect(way.at(-1)).toBeGreaterThan(98);
    expect(Math.max(...way)).toBeLessThanOrEqual(100);
  });

  it("rings with a bounce above 0 and creeps with one below", () => {
    const peak = (bounce: number): number =>
      Math.max(
        ...everyMs(0, 400).map(
          (t) =>
            at(springTo, t, start({ x: 0 }), { to: { x: 100 }, ...springFeel(400, bounce) }).x ?? 0,
        ),
      );
    expect(peak(0.4)).toBeGreaterThan(105);
    expect(peak(-0.4)).toBeLessThan(peak(0));
  });

  it("refuses a bounce that never settles", () => {
    expect(() => springFeel(400, 1)).toThrow(/bounce/);
    expect(() => springFeel(0)).toThrow(/ms/);
  });
});

describe("a hand", () => {
  const REST = { x: 0, y: 0 };

  function held(options?: Parameters<typeof createHand>[2]) {
    const made = bench();
    const card = made.engine.element(CARD, REST);
    card.run(oscillate, { by: { y: 40 }, ms: 1000 });
    const hand = createHand(made.engine, card, options);
    const step = (until: number): void => {
      for (let time = made.clock.now() + 1; time <= until; time += 1) made.clock.to(time);
    };
    const way = (name: string, from: number, until: number): number[] =>
      everyMs(from, until).map((time) => read(made, CARD, name, time, REST));
    /** Moves the hand at `vx`, `vy` px per second for `ms`. */
    const pull = (vx: number, vy: number, ms: number): void => {
      const from = made.clock.now();
      for (let time = from + 1; time <= from + ms; time += 1) {
        hand.move((vx * (time - from)) / 1000, (vy * (time - from)) / 1000);
        step(time);
      }
    };
    return { ...made, card, hand, step, way, pull };
  }

  it("holds what it grabbed under the pointer while its other motion goes on", () => {
    const { hand, step, card } = held();
    step(250);
    const y = card.pose().y ?? 0;
    expect(y).toBeCloseTo(40, 0);
    hand.grab();
    hand.move(30, -20);
    step(700);
    expect(card.pose()).toEqual({ x: 30, y: y - 20 });
    expect(hand.held).toBe(true);
  });

  it("goes back to that motion with no jump and no break in speed", () => {
    const { hand, step, way, pull, card } = held();
    step(400);
    hand.grab();
    pull(600, -500, 200);
    hand.drop();
    expect(hand.held).toBe(false);
    step(1400);
    for (const name of ["x", "y"]) {
      expect(largestStep(way(name, 402, 1400))).toBeLessThan(2);
      expect(largestSpeedStep(way(name, 410, 1400))).toBeLessThan(0.08);
    }
    expect(card.pose().y).toBeCloseTo(40 * Math.sin(2 * Math.PI * 1.4), 6);
    expect(card.pose().x).toBe(0);
  });

  it("starts the move it is dropped into at the speed it was thrown", () => {
    const { hand, step, way, pull, card } = held();
    hand.grab();
    pull(800, 0, 120);
    expect(hand.speed.x).toBeCloseTo(800, 6);
    expect(landing(card.pose().x ?? 0, hand.speed.x, { stops: [0, 300] })).toBe(300);
    hand.drop(snapTo, { stops: { x: [0, 300], y: [0] } });
    expect(hand.speed).toEqual({ x: 0, y: 0 });
    step(2000);
    expect(largestSpeedStep(way("x", 10, 2000))).toBeLessThan(0.2);
    expect(card.pose()).toEqual({ x: 300, y: 0 });
  });

  it("is caught again on its way back exactly where it shows", () => {
    const { hand, step, way, pull, card } = held();
    hand.grab();
    pull(900, 300, 150);
    hand.drop();
    step(260);
    const caught = card.pose();
    hand.grab();
    expect(card.pose()).toEqual(caught);
    step(500);
    expect(card.pose()).toEqual(caught);
    expect(largestStep(way("x", 2, 500))).toBeLessThan(2);
  });

  it("keeps still what the last throw also turned, until it is dropped", () => {
    const { hand, step, card } = held();
    hand.grab();
    hand.drop(springTo, { to: { x: 200, y: 0, rotate: 30 } });
    step(120);
    const turned = card.pose().rotate ?? 0;
    expect(turned).toBeGreaterThan(5);
    hand.grab();
    step(400);
    expect(card.pose().rotate).toBeCloseTo(turned, 9);
  });

  it("moves one key with an axis, and stretches past a band", () => {
    const { hand, step, card } = held({ axis: "x", band: { x: { max: 50, give: 20 } } });
    step(100);
    hand.grab();
    hand.move(500, 90);
    step(250);
    expect(card.pose().x).toBeGreaterThan(60);
    expect(card.pose().x).toBeLessThan(70);
    expect(card.pose().y).toBeCloseTo(40, 6);
  });

  it("does nothing when it is dropped twice or moved while it holds nothing", () => {
    const { hand, step, card, engine } = held();
    const calls: string[] = [];
    engine.onCall((call) => calls.push(call.kind));
    hand.drop();
    hand.move(50, 50);
    step(500);
    expect(calls).toEqual([]);
    expect(card.pose().x).toBe(0);
  });
});

describe("a release with a curve", () => {
  it("leaves and arrives at rest, and may overshoot", () => {
    const made = bench();
    const card = made.engine.element(CARD, { x: 0 });
    card.lane("over", { mode: "replace" });
    card.run(springTo, { to: { x: 100 } }, { lane: "over" });
    made.clock.to(2000);
    card.release("over", { ms: 400, ease: ease.backInOut });
    for (const time of everyMs(2001, 2500)) made.clock.to(time);
    const way = everyMs(2000, 2500).map((time) => read(made, CARD, "x", time, { x: 0 }));
    expect(largestSpeedStep(way)).toBeLessThan(0.03);
    expect(Math.min(...way)).toBeLessThan(-5);
    expect(way.at(-1)).toBe(0);
  });

  it("turns back along the same curve when a run starts midway", () => {
    const made = bench();
    const card = made.engine.element(CARD, { x: 0 });
    card.lane("over", { mode: "replace" });
    card.run(springTo, { to: { x: 100 } }, { lane: "over" });
    made.clock.to(2000);
    card.release("over", { ms: 400, ease: ease.quadIn });
    for (const time of everyMs(2001, 2200)) made.clock.to(time);
    expect(card.pose().x).toBeCloseTo(75, 6);
    card.run(springTo, { to: { x: 100 } }, { lane: "over" });
    for (const time of everyMs(2201, 2500)) made.clock.to(time);
    const way = everyMs(2000, 2500).map((time) => read(made, CARD, "x", time, { x: 0 }));
    expect(largestStep(way)).toBeLessThan(0.51);
    expect(way.at(-1)).toBe(100);
  });
});
