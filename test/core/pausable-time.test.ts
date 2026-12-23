import { describe, expect, it } from "vitest";
import type { Call, Pose } from "../../src/core/index.ts";
import {
  createCollectingWriter,
  createManualClock,
  type Move,
  type PausableTime,
} from "../../src/core/index.ts";
import { easeTo, follow, loop, oscillate } from "../../src/moves/index.ts";
import { record, replay } from "../../src/tools/index.ts";
import { bench, drive, everyMs, frames, largestStep, read, track, type Node } from "./bench.ts";

const REST: Pose = { x: 0 };
const NODE: Node = { name: "node" };

/** Moves 1 px per ms of its own time, and never ends. */
const tick: Move<null> = (t) => ({ x: t });

const pausing = (time: PausableTime, at: readonly number[]): Map<number, () => void> =>
  new Map(at.map((ms, i) => [ms, i % 2 === 0 ? time.pause : time.resume]));

describe("E108: a pausable time reads the ms it has run", () => {
  it("counts from 0 where it is made, holds while paused and goes on from there", () => {
    const b = bench();
    b.clock.to(100);
    const time = b.engine.pausableTime();
    expect([time.current, time.running]).toEqual([0, true]);
    b.clock.to(300);
    expect([time.current, time.speed]).toEqual([200, 1000]);
    time.pause();
    b.clock.to(500);
    expect([time.current, time.speed, time.running]).toEqual([200, 0, false]);
    time.resume();
    b.clock.to(600);
    expect([time.current, time.running]).toEqual([300, true]);
  });

  it("does nothing, and records nothing, when paused twice or resumed while it runs", () => {
    const b = bench();
    const calls: Call<Node>[] = [];
    b.engine.onCall((call) => calls.push(call));
    const time = b.engine.pausableTime({ running: false });
    b.clock.to(100);
    time.pause();
    expect(time.current).toBe(0);
    time.resume();
    b.clock.to(150);
    time.resume();
    b.clock.to(200);
    expect(time.current).toBe(100);
    expect(calls.map((call) => [call.kind, call.time])).toEqual([
      ["pausableTime", 0],
      ["resume", 100],
    ]);
  });

  it("cannot weight a lane", () => {
    const b = bench();
    const element = b.engine.element(NODE, REST);
    const weight = b.engine.pausableTime();
    expect(() => element.lane("a", { mode: "add", weight })).toThrow(TypeError);
  });
});

describe("E108: a run on a pausable time", () => {
  it("holds its pose while paused, asks for no frame, and goes on from there", () => {
    const b = bench();
    const time = b.engine.pausableTime();
    b.engine.element(NODE, REST).run(tick, null, { time });
    drive(b.clock, everyMs(0, 299), pausing(time, [100]));
    expect(b.clock.pending()).toBe(false);
    expect(read(b, NODE, "x", 299, REST)).toBe(100);

    b.clock.to(300);
    time.resume();
    expect(b.clock.pending()).toBe(true);
    drive(b.clock, everyMs(301, 400));
    expect(read(b, NODE, "x", 400, REST)).toBe(200);
    expect(largestStep(track(b, NODE, "x", everyMs(0, 400), REST))).toBe(1);
  });

  it("plays a loop on as if the pause had not been", () => {
    const params = { by: { x: 10 }, ms: 1000, phase: 0.3 };
    const b = bench();
    const time = b.engine.pausableTime();
    b.engine.element(NODE, REST).run(oscillate, params, { time });
    drive(b.clock, everyMs(0, 2600), pausing(time, [337, 2000]));

    const plain = bench();
    plain.engine.element(NODE, REST).run(oscillate, params);
    drive(plain.clock, everyMs(0, 1000));
    for (const [at, ran] of [
      [200, 200],
      [337, 337],
      [1999, 337],
      [2001, 338],
      [2600, 937],
    ] as const)
      expect(read(b, NODE, "x", at, REST)).toBeCloseTo(read(plain, NODE, "x", ran, REST), 9);
  });

  it("counts only the ms it ran towards the move's end", () => {
    const b = bench();
    const time = b.engine.pausableTime();
    const element = b.engine.element(NODE, REST);
    element.run(easeTo, { to: { x: 100 }, ms: 200 }, { time });
    drive(b.clock, everyMs(0, 700), pausing(time, [100, 500]));
    expect(read(b, NODE, "x", 499, REST)).toBe(read(b, NODE, "x", 100, REST));
    expect(read(b, NODE, "x", 590, REST)).toBeLessThan(100);
    expect(read(b, NODE, "x", 601, REST)).toBe(100);
    expect(element.runs().map((run) => run.state)).toEqual(["ended"]);
    expect(b.clock.pending()).toBe(false);
  });

  it("takes a change while paused from where it holds, and moves once resumed", () => {
    const b = bench();
    const time = b.engine.pausableTime();
    const run = b.engine.element(NODE, REST).run(easeTo, { to: { x: 100 }, ms: 200 }, { time });
    const script = pausing(time, [100, 300]);
    script.set(200, () => run.change({ to: { x: -50 }, ms: 200 }));
    drive(b.clock, everyMs(0, 600), script);
    const held = read(b, NODE, "x", 100, REST);
    expect(read(b, NODE, "x", 299, REST)).toBe(held);
    expect(read(b, NODE, "x", 400, REST)).toBeLessThan(held);
    expect(read(b, NODE, "x", 600, REST)).toBe(-50);
    expect(largestStep(track(b, NODE, "x", everyMs(0, 600), REST))).toBeLessThan(2);
  });

  it("reads right long after it began, through many pauses", () => {
    const b = bench();
    const time = b.engine.pausableTime();
    b.engine.element(NODE, REST).run(tick, null, { time });
    const turns = Array.from({ length: 20 }, (_, i) => (i + 1) * 1000);
    drive(b.clock, frames(60, 21000), pausing(time, turns));
    b.clock.to(21500);
    expect(time.current).toBe(11500);
    expect(read(b, NODE, "x", 21500, REST)).toBe(11500);
  });

  it("starts at its own `at`, a clock time, from what the time reads then", () => {
    const b = bench();
    const time = b.engine.pausableTime();
    const turn = loop(easeTo, { ms: 900 });
    b.engine
      .element(NODE, { rotate: 0 })
      .run(turn, { to: { rotate: 90 }, ms: 900, ease: (u: number) => u }, { time, at: 200 });
    drive(b.clock, everyMs(0, 1000), pausing(time, [400, 800]));
    expect(read(b, NODE, "rotate", 200, { rotate: 0 })).toBe(0);
    expect(read(b, NODE, "rotate", 700, { rotate: 0 })).toBeCloseTo(20, 9);
    expect(read(b, NODE, "rotate", 1000, { rotate: 0 })).toBeCloseTo(40, 9);
  });

  it("does not keep a follow on the clock from resting", () => {
    const b = bench();
    const time = b.engine.pausableTime();
    const target = b.engine.element({ name: "target" }, REST);
    target.run(tick, null, { time });
    b.engine.element(NODE, { x: 0, y: 0 }).run(follow, { target, ms: 50 });
    drive(b.clock, everyMs(0, 200), pausing(time, [100]));
    expect(b.clock.pending()).toBe(false);
    expect(read(b, NODE, "x", 200, REST)).toBe(100);
  });
});

describe("E108: watching a pausable time", () => {
  it("calls back on each frame it runs in, and not while it is paused", () => {
    const b = bench();
    const time = b.engine.pausableTime();
    const seen: number[] = [];
    b.engine.watch(time, (ms) => seen.push(ms));
    drive(b.clock, [10, 20, 30, 40, 50], pausing(time, [20]));
    expect(seen).toEqual([10, 20]);
    expect(b.clock.pending()).toBe(false);
  });

  it("crosses a reading as the time runs past it", () => {
    const b = bench();
    const time = b.engine.pausableTime();
    const crossed: number[] = [];
    b.engine.cross(time, 250, () => crossed.push(b.clock.now()));
    drive(b.clock, frames(100, 600), pausing(time, [200, 400]));
    expect(crossed).toEqual([450]);
  });
});

it("E108: a replay plays the same poses", () => {
  const b = bench();
  const recording = record(b.engine);
  const time = b.engine.pausableTime();
  b.engine.element(NODE, REST).run(oscillate, { by: { x: 10 }, ms: 700 }, { time });
  const times = frames(60, 2000);
  drive(b.clock, times, pausing(time, [300, 900, 1400, 1500]));
  recording.stop();

  const clock = createManualClock(0);
  const writer = createCollectingWriter<Node>(clock);
  replay(recording.calls, { clock, writer, times });
  for (const at of times) expect(writer.poseAt(NODE, at)).toEqual(b.writer.poseAt(NODE, at));
});
