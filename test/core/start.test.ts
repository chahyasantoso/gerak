import { describe, expect, it } from "vitest";
import type { Element, Move, Pose, Start } from "../../src/core/index.ts";
import { follow, kick, oscillate, springTo } from "../../src/moves/index.ts";
import { bench, drive, everyMs, largestStep, track, type Node } from "./bench.ts";

const REST: Pose = { x: 0 };

function capture(into: Start[], pose: Pose): Move<Record<string, never>> {
  return (t, start) => {
    if (into.at(-1) !== start) into.push(start);
    return t > 100 ? null : { ...pose };
  };
}

describe("E87: a run's start carries every key its move returns", () => {
  it("starts a key nothing has written at its identity, with speed 0", () => {
    const b = bench();
    const starts: Start[] = [];
    const el = b.engine.element({ name: "pill" }, REST);
    el.run(capture(starts, { scale: 2, opacity: 0.5, y: 3 }), {});
    drive(b.clock, everyMs(0, 20));

    const start = starts.at(-1);
    expect(start?.pose).toEqual({ scale: 1, opacity: 1, y: 0 });
    expect(start?.speed).toEqual({ scale: 0, opacity: 0, y: 0 });
  });

  it("gives the start its lane's mode", () => {
    const b = bench();
    const starts: Start[] = [];
    const el = b.engine.element({ name: "pill" }, REST);
    el.lane("tap", { mode: "add" });
    el.run(capture(starts, { x: 1 }), {});
    el.run(capture(starts, { scale: 1 }), {}, { lane: "tap" });
    drive(b.clock, everyMs(0, 20));

    expect([...new Set(starts.map((start) => start.mode))].sort()).toEqual(["add", "replace"]);
  });

  const cases: readonly (readonly [string, (el: Element<Node>) => void])[] = [
    ["kick", (el) => el.run(kick, { speed: { scale: 4 } }, { lane: "tap" })],
    ["oscillate", (el) => el.run(oscillate, { by: { scale: 0.1 }, ms: 400 }, { lane: "tap" })],
    ["springTo", (el) => el.run(springTo, { to: { scale: 1.2 } })],
  ];
  for (const [name, start] of cases)
    it(`a ${name} on scale with no scale in the rest pose begins at 1 and moves without a jump`, () => {
      const b = bench();
      const node: Node = { name: "pill" };
      const el = b.engine.element(node, REST);
      el.lane("tap", { mode: "add" });
      start(el);
      const times = everyMs(0, 300);
      drive(b.clock, times);

      const scales = track(b, node, "scale", times, { scale: 1 });
      expect(scales[0]).toBeCloseTo(1, 6);
      expect(Math.min(...scales)).toBeGreaterThan(0.5);
      expect(largestStep(scales)).toBeLessThan(0.05);
    });

  it("a follow on scale begins at 1 and joins its target's scale", () => {
    const b = bench();
    const node: Node = { name: "follower" };
    const target = b.engine.element({ name: "lead" }, { x: 0, scale: 2 });
    const el = b.engine.element(node, REST);
    el.run(follow, { target, props: ["scale"], ms: 200 });
    const times = everyMs(0, 300);
    drive(b.clock, times);

    const scales = track(b, node, "scale", times, { scale: 1 });
    expect(scales[0]).toBeCloseTo(1, 6);
    expect(scales.at(-1)).toBeCloseTo(2, 6);
    expect(largestStep(scales)).toBeLessThan(0.05);
  });
});

describe("E88: a kick with no rest settles by its lane's mode", () => {
  it("two kicks 120 ms apart on scale in an add lane settle at 1", () => {
    const b = bench();
    const node: Node = { name: "pill" };
    const el = b.engine.element(node, REST);
    el.lane("tap", { mode: "add" });
    const script = new Map<number, () => void>([
      [0, () => el.run(kick, { speed: { scale: 4 } }, { lane: "tap" })],
      [120, () => el.run(kick, { speed: { scale: 4 } }, { lane: "tap" })],
    ]);
    const times = everyMs(0, 3000);
    drive(b.clock, times, script);

    expect(track(b, node, "scale", [3000], { scale: 1 })[0]).toBeCloseTo(1, 6);
  });

  it("a kick in a replace lane settles where it began", () => {
    const b = bench();
    const node: Node = { name: "card" };
    const el = b.engine.element(node, { x: 0, rotate: 5 });
    el.run(kick, { speed: { rotate: 90 } });
    const times = everyMs(0, 3000);
    drive(b.clock, times);

    expect(track(b, node, "rotate", [3000], {})[0]).toBeCloseTo(5, 6);
  });
});
