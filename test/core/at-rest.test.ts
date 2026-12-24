import { describe, expect, it } from "vitest";
import type { Element, Move, Pose, Run } from "../../src/core/index.ts";
import { easeTo, follow, glide, springTo } from "../../src/moves/index.ts";
import { bench, looseBench, type LooseBench, type Node } from "./bench.ts";
import { slide, toss } from "./fixtures.ts";

const REST: Pose = { x: 0, y: 0, opacity: 1 };

/** Numbers from 0 to 1, the same for the same seed. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

interface Played {
  readonly writer: LooseBench["writer"];
  readonly errors: readonly string[];
}

/** Plays a random scene for `until` ms. With `awake`, a value every element uses is set before each frame. */
function play(seed: number, until: number, awake: boolean): Played {
  const b = looseBench();
  const errors: string[] = [];
  /** Does `work`; following a card that was removed throws, once. */
  const trying = (work: () => void): void => {
    try {
      work();
    } catch (error) {
      errors.push(String(error));
    }
  };
  const { engine, clock } = b;
  const next = seeded(seed);
  const pick = <T>(from: readonly T[]): T => {
    const found = from[Math.floor(next() * from.length)];
    if (found === undefined) throw new Error("nothing to pick from");
    return found;
  };
  const some = (from: number, to: number): number => Math.round(from + next() * (to - from));

  const poke = engine.value(0);
  const progress = engine.value(0);
  const soft = engine.smooth(progress);
  const time = engine.pausableTime();
  const cards = Array.from({ length: 4 }, (_, i) => engine.element({ name: `card ${i}` }, REST));
  const shadow = engine.element({ name: "shadow" }, REST);
  shadow.run(follow, { target: pick(cards), ms: 40, offset: { x: 5 } });
  const tail = engine.element({ name: "tail" }, REST);
  tail.run(follow, { target: shadow, ms: 30 });
  const sum = engine.derive({ name: "sum" }, [pick(cards), tail], (a, t) => ({
    x: (a.x ?? 0) + (t.x ?? 0),
  }));
  const scrubbed = engine.element({ name: "scrubbed" }, REST);
  scrubbed.run(slide, { to: { x: 100 }, ms: 100 }, { time: soft });
  const paused = engine.element({ name: "paused" }, REST);
  paused.run(slide, { to: { y: 80 }, ms: 700 }, { time });
  const crowd = engine.group();
  const word = engine.deriveAll([{ name: "a" }, { name: "b" }], [crowd, sum], (poses, at) => {
    const width = poses.reduce((wide, pose) => wide + Math.abs(pose.x ?? 0), 0);
    return [{ x: width }, { x: (at.x ?? 0) - width }];
  });
  const all: readonly Element<Node>[] = [...cards, shadow, tail, sum, scrubbed, paused, ...word];
  for (const element of all) {
    element.lane("poked", { mode: "add", weight: poke });
    element.lane("extra", { mode: "add", weight: soft });
  }

  const runs: Run<{ to: Partial<Pose> }>[] = [];
  const calls: readonly (() => void)[] = [
    () => runs.push(pick(cards).run(springTo, { to: { x: some(-90, 90), y: some(-90, 90) } })),
    () => pick(all).run(easeTo, { to: { opacity: next() }, ms: some(50, 300) }),
    () => pick(cards).run(slide, { to: { x: 60 }, ms: 200 }, { at: clock.now() + some(20, 400) }),
    () => pick(cards).run(glide, { max: { x: some(0, 200) } }),
    () => pick(all).run(toss, { vx: 90, vy: -80, g: 400, ms: 300 }, { lane: "extra" }),
    () => pick(all).release("extra", { ms: some(20, 200) }),
    () => (runs.length > 0 ? pick(runs).change({ to: { x: some(-90, 90) } }) : undefined),
    () => (runs.length > 0 ? pick(runs).stop() : undefined),
    () => progress.set(next() * 100),
    () => (next() < 0.5 ? time.pause() : time.resume()),
    () => crowd.join(pick([...cards, tail])),
    () => crowd.leave(pick([...cards, tail])),
    () => pick(all).cut(),
    () => engine.reduceMotion(next() < 0.3),
    () => (next() < 0.2 ? pick(cards).remove() : undefined),
  ];

  let now = 0;
  while (now < until) {
    now += next() < 0.15 ? some(300, 1500) : some(1, 30);
    clock.set(now);
    if (awake) trying(() => poke.set(poke.current === 0 ? 1 : 0));
    trying(clock.frame);
    if (next() < 0.25) {
      clock.set(now + 0.5);
      trying(pick(calls));
    }
  }
  return { writer: b.writer, errors };
}

describe("E119: skipping what is at rest changes no frame", () => {
  it("writes the poses and cuts that an engine writes that works every element out", () => {
    let written = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const skipping = play(seed, 12000, false);
      const awake = play(seed, 12000, true);
      expect(skipping.errors, `seed ${seed}`).toEqual(awake.errors);
      expect(skipping.writer.writes, `seed ${seed}`).toEqual(awake.writer.writes);
      expect(skipping.writer.cuts, `seed ${seed}`).toEqual(awake.writer.cuts);
      expect(skipping.writer.detached, `seed ${seed}`).toEqual(awake.writer.detached);
      written += skipping.writer.writes.length;
    }
    expect(written).toBeGreaterThan(5000);
  });

  it("works out no element at rest while another moves", () => {
    const b = bench();
    let calls = 0;
    const counted: Move<null> = (t) => {
      calls += 1;
      return { x: Math.min(t, 50) };
    };
    const still = b.engine.value(80);
    for (let i = 0; i < 20; i += 1)
      b.engine.element({ name: `still ${i}` }, REST).run(counted, null, { time: still });
    b.engine.element({ name: "moving" }, REST).run(slide, { to: { x: 100 }, ms: 5000 });
    for (let i = 0; i < 5; i += 1) b.clock.step(16);
    calls = 0;
    for (let i = 0; i < 100; i += 1) b.clock.step(16);
    expect(calls).toBe(0);
    still.set(20);
    b.clock.step(16);
    expect(calls).toBeGreaterThan(0);
  });
});
