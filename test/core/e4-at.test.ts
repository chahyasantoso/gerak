import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { bench, drive, everyMs, read, type Node } from "./bench.ts";
import { tick } from "./fixtures.ts";

const REST: Pose = { x: 0 };

describe("E4: a run with a later `at` starts exactly then", () => {
  it("six runs staggered by 80 ms each start at their time to the ms", () => {
    const b = bench();
    const nodes: Node[] = Array.from({ length: 6 }, (_, i) => ({ name: `card-${i}` }));
    nodes.forEach((node, i) => {
      b.engine.element(node, REST).run(tick, { rate: 0.1 }, { at: i * 80 });
    });
    drive(b.clock, everyMs(0, 600));

    nodes.forEach((node, i) => {
      const at = i * 80;
      if (at > 0) expect(read(b, node, "x", at - 1, REST)).toBe(0);
      expect(read(b, node, "x", at, REST)).toBe(0);
      expect(read(b, node, "x", at + 5, REST)).toBeCloseTo(0.5, 9);
    });
  });

  it("an `at` earlier than now starts now", () => {
    const b = bench();
    const node: Node = { name: "late" };
    b.clock.to(100);
    b.engine.element(node, REST).run(tick, { rate: 0.1 }, { at: 40 });
    drive(b.clock, everyMs(100, 200));

    expect(read(b, node, "x", 110, REST)).toBeCloseTo(1, 9);
  });

  it("before a run starts, change replaces its params and stop cancels it", () => {
    const b = bench();
    const changed: Node = { name: "changed" };
    const cancelled: Node = { name: "cancelled" };
    const first = b.engine.element(changed, REST).run(tick, { rate: 0.1 }, { at: 100 });
    const second = b.engine.element(cancelled, REST).run(tick, { rate: 0.1 }, { at: 100 });
    drive(
      b.clock,
      everyMs(0, 200),
      new Map([
        [
          50,
          () => {
            first.change({ rate: 0.3 });
            second.stop();
          },
        ],
      ]),
    );

    expect(read(b, changed, "x", 99, REST)).toBe(0);
    expect(read(b, changed, "x", 110, REST)).toBeCloseTo(3, 9);
    expect(read(b, cancelled, "x", 200, REST)).toBe(0);
  });
});
