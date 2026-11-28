import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { bench, drive, everyMs, read, type Node } from "./bench.ts";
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
});
