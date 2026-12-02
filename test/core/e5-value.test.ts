import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { springTo } from "../../src/moves/index.ts";
import { bench, drive, driveLoose, everyMs, looseBench, read, type Node } from "./bench.ts";
import { follow, slide } from "./fixtures.ts";

const REST: Pose = { x: 0 };

describe("E5: a run on a value follows the value's set calls", () => {
  it("a move on an engine value reads the set numbers in order", () => {
    const b = bench();
    const node: Node = { name: "scrubbed" };
    const scroll = b.engine.value(0);
    b.engine.element(node, REST).run(follow, { until: 1000 }, { time: scroll });
    const seen: number[] = [];
    for (const n of [10, 25, 5]) {
      scroll.set(n);
      b.clock.step(16);
      seen.push(read(b, node, "x", b.clock.now(), REST));
    }

    expect(seen).toEqual([10, 25, 5]);
  });

  it("ends at the set that makes the move return null, resting at the number before", () => {
    const b = bench();
    const node: Node = { name: "scrub-end" };
    const scroll = b.engine.value(0);
    b.engine.element(node, REST).run(follow, { until: 50 }, { time: scroll });
    const seen: number[] = [];
    for (const n of [20, 100, 30]) {
      scroll.set(n);
      b.clock.step(16);
      seen.push(read(b, node, "x", b.clock.now(), REST));
    }

    expect(seen).toEqual([20, 20, 20]);
    expect(b.clock.pending()).toBe(false);
  });

  it("ends the same way whether or not a frame falls between the sets", () => {
    const settle = (frameTimes: readonly number[]): number => {
      const b = looseBench();
      const node: Node = { name: "scrub-frames" };
      const scroll = b.engine.value(0);
      b.engine.element(node, REST).run(follow, { until: 50 }, { time: scroll });
      driveLoose(
        b.clock,
        frameTimes,
        new Map([
          [10, () => scroll.set(20)],
          [12, () => scroll.set(100)],
          [14, () => scroll.set(30)],
        ]),
      );
      return read(b, node, "x", 32, REST);
    };

    expect(settle([16, 32])).toBe(20);
    expect(settle([13, 16, 32])).toBe(20);
  });

  it("a run on a value already past its end rests at once and lets the loop sleep", () => {
    for (const at of [0, 100]) {
      const b = bench();
      const node: Node = { name: `past-${at}` };
      const scroll = b.engine.value(100);
      b.engine.element(node, REST).run(follow, { until: 50 }, { time: scroll, at });
      drive(b.clock, everyMs(0, 50), new Map([[50, () => scroll.set(120)]]));
      drive(b.clock, everyMs(51, 300));

      expect(b.clock.pending()).toBe(false);
      expect(read(b, node, "x", 300, REST)).toBe(0);
    }
  });

  it("a set wakes a sleeping loop", () => {
    const b = bench();
    const node: Node = { name: "settled" };
    const v = b.engine.value(0);
    b.engine.element(node, REST).run(slide, { to: { x: 10 }, ms: 50 });
    drive(b.clock, everyMs(0, 200));

    expect(read(b, node, "x", 200, REST)).toBe(10);
    expect(b.clock.pending()).toBe(false);
    v.set(3);
    expect(b.clock.pending()).toBe(true);
  });

  it("lets the loop sleep after writing a non-ending value run, and wakes on set", () => {
    const b = bench();
    const node: Node = { name: "sleep-value" };
    const scroll = b.engine.value(0);
    b.engine.element(node, REST).run(follow, { until: 1000 }, { time: scroll });

    b.clock.step(16);
    expect(read(b, node, "x", 16, REST)).toBe(0);
    expect(b.clock.pending()).toBe(false);

    scroll.set(25);
    expect(b.clock.pending()).toBe(true);
    b.clock.step(16);
    expect(read(b, node, "x", 32, REST)).toBe(25);
    expect(b.clock.pending()).toBe(false);
  });

  it("keeps the loop awake until a future value run starts, then sleeps", () => {
    const b = bench();
    const node: Node = { name: "future-value" };
    const scroll = b.engine.value(30);
    b.engine.element(node, REST).run(follow, { until: 1000 }, { time: scroll, at: 100 });

    b.clock.to(50);
    expect(read(b, node, "x", 50, REST)).toBe(0);
    expect(b.clock.pending()).toBe(true);

    b.clock.to(100);
    expect(read(b, node, "x", 100, REST)).toBe(30);
    expect(b.clock.pending()).toBe(false);
  });

  it("keeps the loop awake while a value run's lane fades out, then sleeps", () => {
    const b = bench();
    const node: Node = { name: "release-value" };
    const scroll = b.engine.value(40);
    const el = b.engine.element(node, REST);
    el.lane("scrub", { mode: "replace", order: 1 });
    el.run(follow, { until: 1000 }, { lane: "scrub", time: scroll });

    b.clock.to(16);
    expect(read(b, node, "x", 16, REST)).toBe(40);
    expect(b.clock.pending()).toBe(false);

    el.release("scrub", { ms: 100 });
    expect(b.clock.pending()).toBe(true);
    b.clock.to(66);
    expect(read(b, node, "x", 66, REST)).toBeCloseTo(20, 5);
    expect(b.clock.pending()).toBe(true);

    b.clock.to(116);
    expect(read(b, node, "x", 116, REST)).toBe(0);
    expect(b.clock.pending()).toBe(false);
  });
});

describe("E41: a set that ends a value run, at the time a run above it starts", () => {
  it("starts the run above from the ended run's rest in either order", () => {
    // The value climbs 3200 units a second, so a start sampled from the unended run would carry a spike.
    const frames = (setFirst: boolean | undefined): number[] => {
      const b = bench();
      const node: Node = { name: "lifted" };
      const scroll = b.engine.value(0);
      const element = b.engine.element(node, setFirst === undefined ? { x: 45 } : REST);
      if (setFirst !== undefined) {
        element.run(follow, { until: 50 }, { time: scroll });
        scroll.set(20);
      }
      b.clock.step(8);
      if (setFirst !== undefined) scroll.set(45);
      b.clock.set(10);
      const lift = (): void => {
        element.lane("top", { mode: "replace", order: 1 });
        element.run(springTo, { to: { x: 200 } }, { lane: "top" });
      };
      if (setFirst === true) scroll.set(52);
      lift();
      if (setFirst === false) scroll.set(52);
      b.clock.to(10);
      b.clock.step(16);
      b.clock.step(16);
      return [10, 26, 42].map((time) => read(b, node, "x", time, REST));
    };
    const atRest = frames(undefined);
    expect(atRest[0]).toBe(45);
    expect(frames(true)).toEqual(atRest);
    expect(frames(false)).toEqual(atRest);
  });
});
