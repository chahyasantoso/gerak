import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { bench, drive, everyMs, largestSpeedStep, largestStep, track, type Node } from "./bench.ts";
import { glide, slide } from "./fixtures.ts";

const REST: Pose = { x: 0 };
const MS = everyMs(0, 1500);

describe("E2: a run started or changed mid-motion keeps pose and speed continuous", () => {
  it("three springs 80 ms apart show no pose step above 0.5 px and no speed step", () => {
    const b = bench();
    const node: Node = { name: "spring" };
    const el = b.engine.element(node, REST);
    el.run(glide, { to: { x: 60 } });
    drive(
      b.clock,
      MS,
      new Map([
        [80, () => el.run(glide, { to: { x: -40 } })],
        [160, () => el.run(glide, { to: { x: 80 } })],
      ]),
    );
    const xs = track(b, node, "x", MS, REST);

    expect(Math.max(...xs)).toBeGreaterThan(70);
    expect(Math.abs((xs[1500] ?? 0) - 80)).toBeLessThan(1);
    expect(largestStep(xs)).toBeLessThan(0.5);
    expect(largestSpeedStep(xs)).toBeLessThan(0.02);
  });

  it("a change mid-ease shows no pose step above 0.5 px and no speed step", () => {
    const b = bench();
    const node: Node = { name: "ease" };
    const el = b.engine.element(node, REST);
    const run = el.run(slide, { to: { x: 100 }, ms: 400 });
    drive(b.clock, MS, new Map([[200, () => run.change({ to: { x: 150 }, ms: 400 })]]));
    const xs = track(b, node, "x", MS, REST);

    expect(xs[200]).toBeGreaterThan(30);
    expect(xs[600]).toBeCloseTo(150, 9);
    expect(largestStep(xs)).toBeLessThan(0.5);
    expect(largestSpeedStep(xs)).toBeLessThan(0.02);
  });
});
