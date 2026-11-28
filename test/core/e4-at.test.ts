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
});
