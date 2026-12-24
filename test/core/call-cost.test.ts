import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Element,
  type Engine,
  type Pose,
} from "../../src/core/index.ts";
import { easeTo, follow } from "../../src/moves/index.ts";
import { follow as track } from "./fixtures.ts";

/** The poses `node` was written at 16, 26 and 42 ms when `first` and then `second` are called at
 * 10 ms, each after a burst of particles, on a page `setup` made at 0 ms. */
function framesOf<T>(
  setup: (engine: Engine<Particle>) => T,
  node: (made: T) => Particle,
  first: (made: T) => void,
  second: (made: T) => void,
): (Pose | undefined)[] {
  const clock = createManualClock(0);
  const writer = createCollectingWriter<Particle>(clock);
  const engine = createEngine({ clock, writer });
  const made = setup(engine);
  clock.step(10);
  const burstAt = (from: number): void => {
    for (let i = from; i < from + 20; i += 1)
      engine.element({ i }, { x: 0 }).run(easeTo, { to: { x: 10 }, ms: 100 });
  };
  burstAt(100);
  first(made);
  burstAt(200);
  second(made);
  clock.step(16);
  clock.step(16);
  return [16, 26, 42].map((time) => writer.poseAt(node(made), time));
}

type Particle = { readonly i: number };

const BATCH = 200;

function quiet(): Engine<Particle> & { readonly step: (ms: number) => void } {
  const clock = createManualClock(0);
  const writer = { write: (_node: Particle, _pose: Pose) => {}, detach: (_node: Particle) => {} };
  return Object.assign(createEngine({ clock, writer }), { step: (ms: number) => clock.step(ms) });
}

/** The ms the fastest of five rounds took to make `BATCH` elements with a run each and to remove
 * them, beside `settled` elements whose moves have ended. */
function beside(settled: number): { readonly make: number; readonly remove: number } {
  const engine = quiet();
  for (let i = 0; i < settled; i += 1)
    engine.element({ i }, { x: 0 }).run(easeTo, { to: { x: 10 }, ms: 16 });
  engine.step(16);
  engine.step(16);
  let make = Number.POSITIVE_INFINITY;
  let remove = Number.POSITIVE_INFINITY;
  for (let round = 0; round < 5; round += 1) {
    const made: Element<Particle>[] = [];
    let start = performance.now();
    for (let i = 0; i < BATCH; i += 1) {
      const element = engine.element({ i }, { x: 0 });
      element.run(easeTo, { to: { x: 10 }, ms: 16 });
      made.push(element);
    }
    make = Math.min(make, performance.now() - start);
    engine.step(16);
    start = performance.now();
    for (const element of made) element.remove();
    remove = Math.min(remove, performance.now() - start);
    engine.step(16);
  }
  return { make, remove };
}

/** The ms it takes to make `count` elements with a run each at one time, each run starting at once or `later` ms
 * apart. */
function burst(count: number, later: number): number {
  const engine = quiet();
  const start = performance.now();
  for (let i = 0; i < count; i += 1)
    engine.element({ i }, { x: 0 }).run(easeTo, { to: { x: 10 }, ms: 16 }, { at: i * later });
  return performance.now() - start;
}

/** How many times as long 4000 elements take in one burst as in eight bursts of 500, by the fastest of eight rounds
 * of each. Both make as many and take turns, so a busy machine slows both alike. */
function growth(later: number): number {
  const best = { apart: Number.POSITIVE_INFINITY, together: Number.POSITIVE_INFINITY };
  for (let round = 0; round < 8; round += 1) {
    let apart = 0;
    for (let i = 0; i < 8; i += 1) apart += burst(500, later);
    best.apart = Math.min(best.apart, apart);
    best.together = Math.min(best.together, burst(4000, later));
  }
  return best.together / best.apart;
}

describe("E40: a call costs what it can change", () => {
  it("makes and removes elements beside 4000 settled ones nearly as fast as beside 200", () => {
    beside(200);
    const few = beside(200);
    const many = beside(4000);
    expect(many.make).toBeLessThan(few.make * 4);
    expect(many.remove).toBeLessThan(few.remove * 4);
  });

  it("makes 4000 elements at one time, or scheduled later, in well under the 8 times eight bursts of 500 that a cost per pair would take", () => {
    expect(growth(0)).toBeLessThan(4);
    expect(growth(1)).toBeLessThan(4);
  });

  it("a follower's takeover and its leader's change at one time, among a burst, draw the same in either order", () => {
    const frames = (leaderFirst: boolean): (Pose | undefined)[] => {
      const clock = createManualClock(0);
      const writer = createCollectingWriter<Particle>(clock);
      const engine = createEngine({ clock, writer });
      const leaderNode = { i: 0 };
      const followerNode = { i: 1 };
      const leader = engine.element(leaderNode, { x: 0 });
      const follower = engine.element(followerNode, { x: 0 });
      leader.lane("lift", { mode: "add", weight: 0 });
      leader.run(easeTo, { to: { x: 100 }, ms: 1 }, { lane: "lift" });
      follower.run(follow, { target: leader, ms: 0, props: ["x"] });
      clock.step(10);
      const burstAt = (from: number): void => {
        for (let i = from; i < from + 20; i += 1)
          engine.element({ i }, { x: 0 }).run(easeTo, { to: { x: 10 }, ms: 100 });
      };
      // A lane's weight counts at every time, so this moves the leader at the call's own time too.
      const moveLeader = (): void => {
        leader.lane("lift", { mode: "add", weight: 1 });
      };
      const takeOver = (): void => {
        follower.run(easeTo, { to: { x: 0 }, ms: 50 });
      };
      burstAt(2);
      if (leaderFirst) moveLeader();
      else takeOver();
      burstAt(22);
      if (leaderFirst) takeOver();
      else moveLeader();
      clock.step(16);
      clock.step(16);
      return [16, 26, 42].map((time) => writer.poseAt(followerNode, time));
    };
    expect(frames(false)).toEqual(frames(true));
  });

  it("a takeover of a run on a value and a set of that value at one time draw the same in either order", () => {
    const setup = (engine: Engine<Particle>) => {
      const node = { i: 0 };
      const value = engine.value(0);
      const element = engine.element(node, { x: 0 });
      element.run(track, { until: 1000 }, { time: value });
      return { node, value, element };
    };
    const set = ({ value }: ReturnType<typeof setup>): void => value.set(40);
    const takeOver = ({ element }: ReturnType<typeof setup>): void => {
      element.run(easeTo, { to: { x: 0 }, ms: 50 });
    };
    expect(framesOf(setup, (made) => made.node, takeOver, set)).toEqual(
      framesOf(setup, (made) => made.node, set, takeOver),
    );
  });

  it("a follower's takeover and a set of its leader's value at one time draw the same in either order", () => {
    const setup = (engine: Engine<Particle>) => {
      const node = { i: 1 };
      const value = engine.value(0);
      const leader = engine.element({ i: 0 }, { x: 0 });
      leader.run(track, { until: 1000 }, { time: value });
      const follower = engine.element(node, { x: 0 });
      follower.run(follow, { target: leader, ms: 0, props: ["x"] });
      return { node, value, follower };
    };
    const set = ({ value }: ReturnType<typeof setup>): void => value.set(40);
    const takeOver = ({ follower }: ReturnType<typeof setup>): void => {
      follower.run(easeTo, { to: { x: 0 }, ms: 50 });
    };
    expect(framesOf(setup, (made) => made.node, takeOver, set)).toEqual(
      framesOf(setup, (made) => made.node, set, takeOver),
    );
  });

  it("a takeover above a lane weighted by a value and a set of that value at one time draw the same in either order", () => {
    const setup = (engine: Engine<Particle>) => {
      const node = { i: 0 };
      const value = engine.value(0);
      const element = engine.element(node, { x: 0 });
      element.lane("lift", { mode: "add", weight: value });
      element.run(easeTo, { to: { x: 100 }, ms: 1 }, { lane: "lift" });
      element.lane("top", { mode: "replace", order: 9 });
      return { node, value, element };
    };
    const set = ({ value }: ReturnType<typeof setup>): void => value.set(1);
    const takeOver = ({ element }: ReturnType<typeof setup>): void => {
      element.run(easeTo, { to: { x: 0 }, ms: 50 }, { lane: "top" });
    };
    expect(framesOf(setup, (made) => made.node, takeOver, set)).toEqual(
      framesOf(setup, (made) => made.node, set, takeOver),
    );
  });

  it("a set whose learning drops a throwing run relearns every element", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<Particle>(clock);
    const engine = createEngine({ clock, writer });
    const unrelated = engine.value(0);
    const node = { i: 0 };
    const element = engine.element(node, { x: 0 });
    element.lane("mid", { mode: "replace", order: 1 });
    element.lane("top", { mode: "replace", order: 2 });
    element.run(
      (t: number) => {
        if (t >= 6 && t <= 8) throw new Error("boom");
        return { x: 50 };
      },
      null,
      { at: 0 },
    );
    element.run(easeTo, { to: { x: 100 }, ms: 100 }, { lane: "mid", at: 10 });
    element.run((t: number) => (t > 1 ? null : { y: 1 }), null, { lane: "top", at: 7 });
    clock.set(10);
    expect(() => unrelated.set(1)).toThrow("boom");
    clock.to(10);
    expect(writer.poseAt(node, 10)).toEqual({ x: 0, y: 1 });
  });
});
