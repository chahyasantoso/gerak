import { describe, expect, it } from "vitest";
import type { Move } from "../../src/core/index.ts";
import { bench, drive, everyMs, read, type Node } from "./bench.ts";
import { hold } from "./fixtures.ts";

describe("a move that throws when the engine first calls it", () => {
  it("throws from run and leaves nothing behind, so later calls still work", () => {
    const b = bench();
    const node: Node = { name: "survivor" };
    const el = b.engine.element(node, { x: 0 });
    const broken: Move<null> = () => {
      throw new Error("boom");
    };

    expect(() => el.run(broken, null)).toThrow("boom");
    const v = b.engine.value(0);
    expect(() => v.set(1)).not.toThrow();
    el.run(hold, { pose: { x: 5 } });
    drive(b.clock, everyMs(0, 20));

    expect(read(b, node, "x", 20, { x: 0 })).toBe(5);
  });
});
