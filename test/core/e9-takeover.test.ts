import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { bench, drive, everyMs, largestStep, read, track, type Node } from "./bench.ts";
import { glide, hold, shake, toss } from "./fixtures.ts";

const REST: Pose = { x: 0, y: 0 };

describe("E9: a new run takes over only its properties, from its own lane's pose and speed", () => {
  it("an x-only spring started mid-arc leaves the arc's y unchanged", () => {
    const b = bench();
    const node: Node = { name: "cookie" };
    const plain: Node = { name: "arc-only" };
    const el = b.engine.element(node, REST);
    const reference = b.engine.element(plain, REST);
    const arc = { vx: 40, vy: -150, g: 300, ms: 1000 };
    el.run(toss, arc);
    reference.run(toss, arc);
    const ms = everyMs(0, 1200);
    drive(b.clock, ms, new Map([[200, () => el.run(glide, { to: { x: -30 } })]]));

    expect(Math.abs(read(b, plain, "y", 600, REST))).toBeGreaterThan(20);
    expect(
      Math.abs(read(b, node, "x", 600, REST) - read(b, plain, "x", 600, REST)),
    ).toBeGreaterThan(5);
    for (const time of ms.filter((t) => t % 10 === 0))
      expect(read(b, node, "y", time, REST)).toBe(read(b, plain, "y", time, REST));
  });

  it("takeover is for good, and a property a change no longer returns stays where it was", () => {
    const b = bench();
    const node: Node = { name: "taken" };
    const el = b.engine.element(node, REST);
    const both: Pose = { x: 40, y: 60 };
    const older = el.run(hold, { pose: { x: 10, y: 5 } });
    const newer = el.run(hold, { pose: both }, { at: 100 });
    drive(
      b.clock,
      everyMs(0, 400),
      new Map([
        [200, () => newer.change({ pose: { y: 70 } })],
        [300, () => older.change({ pose: { x: 90, y: 90 } })],
      ]),
    );

    expect(read(b, node, "x", 99, REST)).toBe(10);
    expect(read(b, node, "x", 150, REST)).toBe(40);
    expect(read(b, node, "x", 250, REST)).toBe(40);
    expect(read(b, node, "y", 250, REST)).toBe(70);
    expect(read(b, node, "x", 400, REST)).toBe(40);
    expect(read(b, node, "y", 400, REST)).toBe(70);
  });

  it("a main re-target during a wobble shows no step of the wobble's size", () => {
    const b = bench();
    const node: Node = { name: "wobbling" };
    const plain: Node = { name: "main-only" };
    const el = b.engine.element(node, REST);
    const reference = b.engine.element(plain, REST);
    el.lane("wobble", { mode: "add" });
    el.run(glide, { to: { x: 40 } });
    reference.run(glide, { to: { x: 40 } });
    const ms = everyMs(0, 600);
    drive(
      b.clock,
      ms,
      new Map([
        [200, () => el.run(shake, { amp: 15, period: 400 }, { lane: "wobble" })],
        [
          300,
          () => {
            el.run(glide, { to: { x: -20 } });
            reference.run(glide, { to: { x: -20 } });
          },
        ],
      ]),
    );

    expect(read(b, node, "x", 300, REST) - read(b, plain, "x", 300, REST)).toBeGreaterThan(10);
    expect(largestStep(track(b, node, "x", ms, REST))).toBeLessThan(0.5);
  });
});
