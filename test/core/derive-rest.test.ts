import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { easeTo, follow, kick } from "../../src/moves/index.ts";
import { bench } from "./bench.ts";

const FRAME = 1000 / 60;

describe("E100: a derived element keeps the clock running only while something it reads moves", () => {
  it("asks for no frame once its input is at rest, through a chain", () => {
    const b = bench();
    const input = b.engine.element({ name: "input" }, { x: 0 });
    const near = b.engine.derive({ name: "near" }, [input], (p) => ({ x: (p.x ?? 0) + 1 }));
    b.engine.derive({ name: "far" }, [near], (p) => ({ x: (p.x ?? 0) * 2 }));
    b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(false);
  });

  it("wakes with its input, draws its last pose, and rests again", () => {
    const b = bench();
    const node = { name: "derived" };
    const input = b.engine.element({ name: "input" }, { x: 0 });
    b.engine.derive(node, [input], (p) => ({ x: (p.x ?? 0) * 2 }));
    b.clock.step(FRAME);
    input.run(easeTo, { to: { x: 100 }, ms: 100 });
    for (let i = 0; i < 5; i += 1) b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(true);
    for (let i = 0; i < 5; i += 1) b.clock.step(FRAME);
    expect(b.writer.poseAt(node, b.clock.now())).toEqual({ x: 200 });
    expect(b.clock.pending()).toBe(false);
  });

  it("keeps running for its own run in another lane, and for an input's run that waits to start", () => {
    const b = bench();
    const input = b.engine.element({ name: "input" }, { x: 0 });
    const node = { name: "derived" };
    const derived = b.engine.derive(node, [input], (p) => ({ x: p.x ?? 0 }));
    b.clock.step(FRAME);
    derived.run(kick, { speed: { x: 300 } }, { lane: "knock" });
    b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(true);
    b.clock.step(5000);
    b.clock.step(FRAME);
    expect(b.clock.pending()).toBe(false);

    input.run(easeTo, { to: { x: 50 }, ms: 10 }, { at: b.clock.now() + 200 });
    b.clock.step(100);
    expect(b.clock.pending()).toBe(true);
    b.clock.step(200);
    expect(b.writer.poseAt(node, b.clock.now())?.x).toBeCloseTo(50, 6);
  });
});

describe("E101: a derived element is worked out again only when an input's pose changed", () => {
  it("does not call fn while another element moves", () => {
    const b = bench();
    const input = b.engine.element({ name: "input" }, { x: 0 });
    const other = b.engine.element({ name: "other" }, { x: 0 });
    let calls = 0;
    b.engine.derive({ name: "derived" }, [input], (p) => {
      calls += 1;
      return { x: p.x ?? 0 };
    });
    b.clock.step(FRAME);
    other.run(easeTo, { to: { x: 100 }, ms: 1000 });
    b.clock.step(FRAME);
    calls = 0;
    for (let i = 0; i < 10; i += 1) b.clock.step(FRAME);
    expect(calls).toBe(0);
    input.run(easeTo, { to: { x: 10 }, ms: 1000 });
    b.clock.step(FRAME);
    calls = 0;
    b.clock.step(FRAME);
    expect(calls).toBe(1);
  });

  it("is not fooled by an fn that writes on the pose it is given", () => {
    const b = bench();
    const node = { name: "derived" };
    const input = b.engine.element({ name: "input" }, { x: 0 });
    b.engine.derive(node, [input], (p): Pose => {
      p.x = (p.x ?? 0) + 5;
      return p;
    });
    b.clock.step(FRAME);
    input.run(easeTo, { to: { x: 5 }, ms: 1 });
    b.clock.step(FRAME);
    b.clock.step(FRAME);
    expect(b.writer.poseAt(node, b.clock.now())).toEqual({ x: 10 });
  });
});

describe("E102: a time that is a rounding error too old reads the oldest pose the engine keeps", () => {
  // 102.29999999999998 + (499.3 - 102.29999999999998) comes out below 499.3.
  const made = 102.29999999999998;
  const drawn = 500.3;

  it("takes a run on a derived element and on a follower in the same instant as a frame", () => {
    const b = bench();
    const lead = b.engine.element({ name: "lead" }, { x: 7 });
    b.clock.set(made);
    const node = { name: "derived" };
    const derived = b.engine.derive(node, [lead], (p) => ({ x: p.x ?? 0 }));
    const follower = b.engine.element({ name: "follower" }, { x: 7 });
    follower.run(follow, { target: lead, props: ["x"] });
    b.clock.to(drawn);
    expect(made + (drawn - 1 - made)).toBeLessThan(drawn - 1);
    derived.run(kick, { speed: { x: 5 } }, { lane: "knock" });
    follower.run(kick, { speed: { x: 5 } }, { lane: "knock" });
    b.clock.step(FRAME);
    expect(b.writer.poseAt(node, b.clock.now())?.x).toBeGreaterThan(7);
  });
});
