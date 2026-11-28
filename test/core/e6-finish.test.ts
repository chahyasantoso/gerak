import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { bench, drive, everyMs, read, type Node } from "./bench.ts";
import { fade, slide } from "./fixtures.ts";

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
