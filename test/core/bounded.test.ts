import { describe, expect, it } from "vitest";
import type { Move, Pose } from "../../src/core/index.ts";
import { bench, type Node } from "./bench.ts";
import { glide } from "./fixtures.ts";

describe("a long-lived element keeps a bounded cost per frame", () => {
  it("hours of hover in and out and of re-targets do not grow the work a frame does", () => {
    const b = bench();
    const node: Node = { name: "busy" };
    const el = b.engine.element(node, { x: 0, y: 0 });
    el.lane("hover", { mode: "replace", order: 1 });
    let calls = 0;
    const counted: Move<{ readonly to: Pose }> = (t, start, params, world) => {
      calls += 1;
      return glide(t, start, params, world);
    };
    const perFrame: number[] = [];
    for (let round = 0; round < 400; round += 1) {
      el.run(counted, { to: { x: round % 7 } });
      el.run(counted, { to: { y: 10 } }, { lane: "hover" });
      for (let f = 0; f < 8; f += 1) b.clock.step(16);
      el.release("hover", { ms: 60 });
      for (let f = 0; f < 8; f += 1) {
        calls = 0;
        b.clock.step(16);
        perFrame.push(calls);
      }
    }
    const early = Math.max(...perFrame.slice(8, 80));
    const late = Math.max(...perFrame.slice(-80));

    expect(early).toBeGreaterThan(0);
    expect(late).toBeLessThanOrEqual(early);
  });
});
