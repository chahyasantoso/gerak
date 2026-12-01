import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { bench, drive, everyMs, read, type Node } from "./bench.ts";
import { fade, hold, shake, slide, tick } from "./fixtures.ts";

describe("E6: a finished run leaves its last pose; a removed element exits, then leaves", () => {
  it("after a run returns null its last pose stays", () => {
    const b = bench();
    const node: Node = { name: "placed" };
    const rest: Pose = { x: 0 };
    b.engine.element(node, rest).run(slide, { to: { x: 50 }, ms: 100 });
    drive(b.clock, everyMs(0, 400));

    expect(read(b, node, "x", 50, rest)).toBeGreaterThan(5);
    expect(b.writer.poseAt(node, 150)?.x).toBe(50);
    expect(b.writer.poseAt(node, 400)?.x).toBe(50);
  });

  it("stop freezes a run where it is", () => {
    const b = bench();
    const node: Node = { name: "frozen" };
    const rest: Pose = { x: 0 };
    const run = b.engine.element(node, rest).run(tick, { rate: 0.1 });
    drive(b.clock, everyMs(0, 300), new Map([[100, () => run.stop()]]));

    expect(read(b, node, "x", 100, rest)).toBeCloseTo(10, 9);
    expect(read(b, node, "x", 300, rest)).toBeCloseTo(10, 9);
    expect(b.clock.pending()).toBe(false);
  });

  it("a finished run's pose stays as its lane's rest until the lane is released", () => {
    const b = bench();
    const node: Node = { name: "hover-rest" };
    const rest: Pose = { x: 0 };
    const el = b.engine.element(node, rest);
    el.lane("hover", { mode: "replace", order: 1 });
    el.run(hold, { pose: { x: 20 } });
    el.run(slide, { to: { x: 60 }, ms: 100 }, { lane: "hover" });
    drive(b.clock, everyMs(0, 1000), new Map([[800, () => el.release("hover", { ms: 100 })]]));

    expect(read(b, node, "x", 500, rest)).toBe(60);
    expect(read(b, node, "x", 799, rest)).toBe(60);
    expect(read(b, node, "x", 1000, rest)).toBe(20);
  });

  it("an exit plays over the lanes below it, which keep moving", () => {
    const b = bench();
    const node: Node = { name: "shaking-exit" };
    const rest: Pose = { x: 0, opacity: 1 };
    const el = b.engine.element(node, rest);
    el.lane("wobble", { mode: "add" });
    el.run(shake, { amp: 10, period: 200 }, { lane: "wobble" });
    drive(b.clock, everyMs(0, 400), new Map([[100, () => el.remove(fade, { ms: 200 })]]));

    expect(read(b, node, "x", 150, rest)).toBeCloseTo(-10, 9);
    expect(read(b, node, "x", 250, rest)).toBeCloseTo(10, 9);
    expect(read(b, node, "opacity", 200, rest)).toBeCloseTo(0.5, 9);
    expect(b.writer.detached.filter((entry) => entry.node === node)).toHaveLength(1);
  });

  it("after an exit the writer is told to detach the node once, and writes it no more", () => {
    const b = bench();
    const node: Node = { name: "leaving" };
    const rest: Pose = { x: 0, opacity: 1 };
    b.engine.element(node, rest).remove(fade, { ms: 100 });
    drive(b.clock, everyMs(0, 300));

    const detached = b.writer.detached.filter((entry) => entry.node === node);
    expect(detached).toHaveLength(1);
    const when = detached[0]?.time ?? Number.NaN;
    expect(when).toBeGreaterThanOrEqual(100);
    expect(when).toBeLessThanOrEqual(102);
    expect(read(b, node, "opacity", 50, rest)).toBeCloseTo(0.5, 9);
    expect(b.writer.writes.filter((w) => w.node === node && w.time > when)).toEqual([]);
  });

  it("an element removed without an exit is detached once at the next frame", () => {
    const b = bench();
    const node: Node = { name: "gone" };
    b.engine.element(node, { x: 0 }).remove();
    drive(b.clock, everyMs(0, 20));

    const detached = b.writer.detached.filter((entry) => entry.node === node);
    expect(detached).toHaveLength(1);
    expect(detached[0]?.time).toBeLessThanOrEqual(1);
  });
});
