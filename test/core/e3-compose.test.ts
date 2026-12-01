import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { bench, drive, everyMs, read, type Node } from "./bench.ts";
import { hold } from "./fixtures.ts";

const REST: Pose = { x: 0, y: 0, opacity: 1 };
const MS = everyMs(0, 50);

describe("E3: lanes compose by order, replace lanes by weight, add lanes by one table", () => {
  it("an add lane adds to main's x", () => {
    const b = bench();
    const node: Node = { name: "wobbled" };
    const el = b.engine.element(node, REST);
    el.lane("wobble", { mode: "add" });
    el.run(hold, { pose: { x: 100 } });
    el.run(hold, { pose: { x: 7 } }, { lane: "wobble" });
    drive(b.clock, MS);

    expect(read(b, node, "x", 50, REST)).toBe(107);
  });

  it("an add lane multiplies opacity", () => {
    const b = bench();
    const node: Node = { name: "faded" };
    const el = b.engine.element(node, REST);
    el.lane("fade", { mode: "add" });
    el.run(hold, { pose: { opacity: 0.8 } });
    el.run(hold, { pose: { opacity: 0.5 } }, { lane: "fade" });
    drive(b.clock, MS);

    expect(read(b, node, "opacity", 50, REST)).toBeCloseTo(0.4, 12);
  });

  it("an add lane multiplies scale, scaleX, scaleY and scaleZ, over the rest pose where main writes none", () => {
    const b = bench();
    const node: Node = { name: "pulsed" };
    const rest: Pose = { scale: 2, scaleX: 1, scaleY: 1, scaleZ: 2 };
    const el = b.engine.element(node, rest);
    el.lane("pulse", { mode: "add" });
    el.run(hold, { pose: { scaleX: 3 } });
    el.run(hold, { pose: { scale: 1.5, scaleX: 0.5, scaleY: 4, scaleZ: 0.5 } }, { lane: "pulse" });
    drive(b.clock, MS);

    expect(read(b, node, "scale", 50, rest)).toBe(3);
    expect(read(b, node, "scaleX", 50, rest)).toBe(1.5);
    expect(read(b, node, "scaleY", 50, rest)).toBe(4);
    expect(read(b, node, "scaleZ", 50, rest)).toBe(1);
  });

  it("a replace lane at weight 0.3 goes 30% of the way, and what it does not write shows through", () => {
    const b = bench();
    const node: Node = { name: "walked" };
    const el = b.engine.element(node, REST);
    el.lane("walk", { mode: "replace", order: 1, weight: 0.3 });
    el.run(hold, { pose: { x: 100, y: 20 } });
    el.run(hold, { pose: { x: 200 } }, { lane: "walk" });
    drive(b.clock, MS);

    expect(read(b, node, "x", 50, REST)).toBeCloseTo(130, 9);
    expect(read(b, node, "y", 50, REST)).toBe(20);
  });

  it("a replace lane's weight can be an engine value", () => {
    const b = bench();
    const node: Node = { name: "weighed" };
    const el = b.engine.element(node, REST);
    const weight = b.engine.value(0.3);
    el.lane("walk", { mode: "replace", order: 1, weight });
    el.run(hold, { pose: { x: 100 } });
    el.run(hold, { pose: { x: 200 } }, { lane: "walk" });
    drive(b.clock, MS, new Map([[30, () => weight.set(0.6)]]));

    expect(read(b, node, "x", 29, REST)).toBeCloseTo(130, 9);
    expect(read(b, node, "x", 50, REST)).toBeCloseTo(160, 9);
  });

  it("order decides which lane composes over which", () => {
    const below = bench();
    const addFirst: Node = { name: "add-first" };
    const a = below.engine.element(addFirst, REST);
    a.lane("wobble", { mode: "add", order: 1 });
    a.lane("walk", { mode: "replace", order: 2 });
    a.run(hold, { pose: { x: 100 } });
    a.run(hold, { pose: { x: 7 } }, { lane: "wobble" });
    a.run(hold, { pose: { x: 200 } }, { lane: "walk" });
    drive(below.clock, MS);

    const above = bench();
    const addLast: Node = { name: "add-last" };
    const c = above.engine.element(addLast, REST);
    c.lane("walk", { mode: "replace", order: 1 });
    c.lane("wobble", { mode: "add", order: 2 });
    c.run(hold, { pose: { x: 100 } });
    c.run(hold, { pose: { x: 7 } }, { lane: "wobble" });
    c.run(hold, { pose: { x: 200 } }, { lane: "walk" });
    drive(above.clock, MS);

    expect(read(below, addFirst, "x", 50, REST)).toBe(200);
    expect(read(above, addLast, "x", 50, REST)).toBe(207);
  });
});
