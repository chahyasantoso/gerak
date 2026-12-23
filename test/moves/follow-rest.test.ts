import { describe, expect, it } from "vitest";
import { easeTo, follow, type FollowParams } from "../../src/moves/index.ts";
import { bench } from "../core/bench.ts";

const FRAME = 1000 / 60;

describe("E106: a follow that has caught a target at rest asks for no frame", () => {
  it("keeps frames coming while it catches, then rests, and wakes with its target", () => {
    const b = bench();
    const node = { name: "follower" };
    const target = b.engine.element({ name: "target" }, { x: 40, y: 0 });
    b.engine.element(node, { x: 0, y: 0 }).run(follow, { target, offset: { x: 5 }, ms: 100 });
    for (let i = 0; i < 5; i += 1) b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(true);
    for (let i = 0; i < 3; i += 1) b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(false);
    expect(b.writer.poseAt(node, b.clock.now())).toEqual({ x: 45, y: 0 });

    b.clock.step(5000);
    target.run(easeTo, { to: { x: 100 }, ms: 100 });
    for (let i = 0; i < 3; i += 1) b.clock.step(FRAME);
    const x = b.writer.poseAt(node, b.clock.now())?.x ?? 0;
    expect(x).toBeGreaterThan(45);
    expect(x).toBeLessThan(105);
    for (let i = 0; i < 6; i += 1) b.clock.step(FRAME);
    expect(b.writer.poseAt(node, b.clock.now())).toEqual({ x: 105, y: 0 });
    expect(b.clock.pending()).toBe(false);
  });

  it("rests through a chain of followers, and catches again after a change", () => {
    const b = bench();
    const node = { name: "far" };
    const target = b.engine.element({ name: "target" }, { x: 10, y: 0 });
    const near = b.engine.element({ name: "near" }, { x: 0, y: 0 });
    near.run(follow, { target, ms: 50 });
    const run = b.engine
      .element(node, { x: 0, y: 0 })
      .run<FollowParams>(follow, { target: near, ms: 50 });
    for (let i = 0; i < 5; i += 1) b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(false);

    run.change({ target: near, offset: { x: 3 }, ms: 200 });
    for (let i = 0; i < 6; i += 1) b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(true);
    for (let i = 0; i < 8; i += 1) b.clock.step(FRAME);
    expect(b.writer.poseAt(node, b.clock.now())).toEqual({ x: 13, y: 0 });
    expect(b.clock.pending()).toBe(false);
  });

  it("still reports a target that was removed under it", () => {
    const b = bench();
    const target = b.engine.element({ name: "target" }, { x: 10, y: 0 });
    b.engine.element({ name: "follower" }, { x: 0, y: 0 }).run(follow, { target, ms: 0 });
    b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(false);
    target.remove({ now: true });
    expect(() => {
      for (let i = 0; i < 3; i += 1) b.clock.step(FRAME);
    }).toThrow("not in this engine's page");
  });
});
