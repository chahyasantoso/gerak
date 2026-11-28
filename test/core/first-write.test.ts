import { describe, expect, it } from "vitest";
import { bench, type Node } from "./bench.ts";

describe("a new element", () => {
  it("gets its rest pose at once, so it never shows at its layout place", () => {
    const b = bench();
    const node: Node = { name: "new" };
    b.clock.to(40);
    b.engine.element(node, { x: 0, y: 120, opacity: 0 });

    expect(b.writer.writes).toEqual([{ time: 40, node, pose: { x: 0, y: 120, opacity: 0 } }]);
  });
});
