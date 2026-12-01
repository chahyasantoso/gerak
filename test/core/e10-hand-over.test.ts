import { describe, expect, it } from "vitest";
import type { Move, Pose, Start } from "../../src/core/index.ts";
import { bench, drive, everyMs, largestStep, read, track, type Node } from "./bench.ts";
import { glide, hold, slide } from "./fixtures.ts";

const REST: Pose = { x: 0, y: 0 };
const MS = everyMs(0, 1100);

describe("E10: a replace lane takes over from where the element is and hands back with no jump", () => {
  it("a hover's first run starts at the pose below it, and its release ends showing main exactly", () => {
    const b = bench();
    const node: Node = { name: "hovered" };
    const plain: Node = { name: "main-only" };
    const el = b.engine.element(node, REST);
    const reference = b.engine.element(plain, REST);
    el.lane("hover", { mode: "replace", order: 2 });
    el.run(glide, { to: { x: 40 } });
    reference.run(glide, { to: { x: 40 } });

    const starts: Start[] = [];
    const watched: Move<{ readonly to: Pose }> = (t, start, params, world) => {
      if (t === 0) starts.push(start);
      return glide(t, start, params, world);
    };
    drive(
      b.clock,
      MS,
      new Map([
        [200, () => el.run(watched, { to: { x: 80 } }, { lane: "hover" })],
        [600, () => el.release("hover", { ms: 200 })],
      ]),
    );

    const atHover = starts.filter((start) => start.at === 200);
    expect(atHover.length).toBeGreaterThan(0);
    const below = read(b, plain, "x", 200, REST);
    expect(below).toBeGreaterThan(10);
    for (const start of atHover) expect(start.pose.x).toBeCloseTo(below, 9);

    const shown = track(b, node, "x", MS, REST);
    expect(
      Math.abs(read(b, node, "x", 500, REST) - read(b, plain, "x", 500, REST)),
    ).toBeGreaterThan(20);
    expect(largestStep(shown)).toBeLessThan(0.5);
    expect(b.writer.poseAt(node, 850)).toEqual(b.writer.poseAt(plain, 850));
    expect(b.writer.poseAt(node, 1100)).toEqual(b.writer.poseAt(plain, 1100));
  });

  it("a run started on the ms its lane empties starts from below, with no jump and no speed", () => {
    for (const ms of [200, 0]) {
      const b = bench();
      const node: Node = { name: `emptied-${ms}` };
      const el = b.engine.element(node, REST);
      el.lane("hover", { mode: "replace", order: 2 });
      el.run(hold, { pose: { x: 50 } }, { lane: "hover" });
      const empties = 100 + ms;
      const times = everyMs(0, 1200);
      drive(
        b.clock,
        times,
        new Map([
          [100, () => el.release("hover", { ms })],
          [empties, () => el.run(glide, { to: { x: 80 } }, { lane: "hover" })],
        ]),
      );
      const shown = track(b, node, "x", times, REST);

      expect(read(b, node, "x", 99, REST)).toBe(50);
      expect(read(b, node, "x", 1200, REST)).toBeGreaterThan(75);
      expect(largestStep(shown.slice(empties + 1))).toBeLessThan(0.5);
    }
  });

  it("a run started during the release's fade brings the lane back with no jump", () => {
    const b = bench();
    const node: Node = { name: "re-hovered" };
    const plain: Node = { name: "main-only" };
    const el = b.engine.element(node, REST);
    const reference = b.engine.element(plain, REST);
    el.lane("hover", { mode: "replace", order: 2 });
    el.run(glide, { to: { x: 40 } });
    reference.run(glide, { to: { x: 40 } });
    const ms = everyMs(0, 2000);
    drive(
      b.clock,
      ms,
      new Map([
        [200, () => el.run(glide, { to: { x: 80 } }, { lane: "hover" })],
        [600, () => el.release("hover", { ms: 200 })],
        [700, () => el.run(glide, { to: { x: 70 } }, { lane: "hover" })],
      ]),
    );

    expect(largestStep(track(b, node, "x", ms, REST))).toBeLessThan(0.5);
    expect(read(b, node, "x", 2000, REST)).toBeCloseTo(70, 1);
    expect(read(b, node, "x", 2000, REST) - read(b, plain, "x", 2000, REST)).toBeGreaterThan(20);
  });

  it("holds a scheduled release until `at`, keeps the loop awake, fades smoothly, then sleeps", () => {
    const b = bench();
    const node: Node = { name: "scheduled-release" };
    const el = b.engine.element(node, REST);
    el.lane("hover", { mode: "replace", order: 2 });
    el.run(slide, { to: { x: 40 }, ms: 100 });
    el.run(slide, { to: { x: 80 }, ms: 100 }, { lane: "hover" });
    el.release("hover", { ms: 200, at: 500 });

    drive(b.clock, everyMs(0, 250));
    expect(read(b, node, "x", 250, REST)).toBe(80);
    expect(b.clock.pending()).toBe(true);

    drive(b.clock, everyMs(251, 900));
    expect(read(b, node, "x", 500, REST)).toBe(80);
    expect(read(b, node, "x", 600, REST)).toBeCloseTo(60, 5);
    expect(read(b, node, "x", 700, REST)).toBe(40);
    expect(read(b, node, "x", 900, REST)).toBe(40);
    expect(b.clock.pending()).toBe(false);
    expect(largestStep(track(b, node, "x", everyMs(490, 900), REST))).toBeLessThan(0.5);
  });

  it("empties at `at` when ms is 0 and sleeps afterward", () => {
    const b = bench();
    const node: Node = { name: "instant-scheduled" };
    const el = b.engine.element(node, REST);
    el.lane("hover", { mode: "replace", order: 2 });
    el.run(hold, { pose: { x: 50 } }, { lane: "hover" });
    el.release("hover", { ms: 0, at: 300 });

    drive(b.clock, everyMs(0, 299));
    expect(read(b, node, "x", 299, REST)).toBe(50);
    expect(b.clock.pending()).toBe(true);

    drive(b.clock, everyMs(300, 400));
    expect(read(b, node, "x", 300, REST)).toBe(0);
    expect(b.clock.pending()).toBe(false);
  });

  it("clamps a past `at` to now instead of fading retroactively", () => {
    const b = bench();
    const node: Node = { name: "past-release" };
    b.clock.to(200);
    const el = b.engine.element(node, REST);
    el.lane("hover", { mode: "replace", order: 2 });
    el.run(hold, { pose: { x: 50 } }, { lane: "hover" });
    el.release("hover", { ms: 200, at: 50 });

    drive(b.clock, everyMs(201, 500));
    expect(read(b, node, "x", 300, REST)).toBeCloseTo(25, 5);
    expect(read(b, node, "x", 400, REST)).toBe(0);
    expect(b.clock.pending()).toBe(false);
  });
});
