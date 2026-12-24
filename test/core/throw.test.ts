import { describe, expect, it } from "vitest";
import type { Move, Pose } from "../../src/core/index.ts";
import { easeTo, follow, scrub, springTo } from "../../src/moves/index.ts";
import { createEngine, createManualClock } from "../../src/core/index.ts";
import { bench, read, type Node } from "./bench.ts";

const REST: Pose = { x: 0, y: 0 };

/** Climbs in x for 400 ms, then throws. */
const breaksAfter400: Move<null> = (t) => {
  if (t > 400) throw new RangeError("breaks after 400 ms");
  return { x: t / 4 };
};

describe("E23: a throwing move in a tick or value.set drops only its run and keeps the engine alive", () => {
  it("drops a move that throws in a tick while another element keeps moving and flushes", () => {
    const b = bench();
    const bad: Node = { name: "bad-move" };
    const good: Node = { name: "good-spring" };
    const badEl = b.engine.element(bad, REST);
    const goodEl = b.engine.element(good, REST);

    badEl.run(breaksAfter400, null);
    goodEl.run(springTo, { to: { x: 100 } });

    b.clock.to(400);
    const beforeGood = read(b, good, "x", 400, REST);
    expect(beforeGood).toBeGreaterThan(0);

    // At 450, breaksAfter400 throws RangeError.
    expect(() => b.clock.step(50)).toThrow(RangeError);

    // The other element still advanced in that same tick, flush ran, and the loop stayed scheduled.
    const duringGood = read(b, good, "x", 450, REST);
    expect(duringGood).toBeGreaterThan(beforeGood);
    expect(b.writer.flushes).toContain(450);
    expect(b.clock.pending()).toBe(true);

    // Later steps do not throw and the good element continues to settle.
    expect(() => b.clock.step(50)).not.toThrow();
    expect(() => b.clock.step(200)).not.toThrow();
    expect(read(b, good, "x", 700, REST)).toBeGreaterThanOrEqual(duringGood);
    expect(read(b, bad, "x", 700, REST)).toBe(0);
  });

  it("drops a scrubbed move that throws under value.set, keeps the new value, and lets later ticks run", () => {
    const b = bench();
    const node: Node = { name: "bad-scrub" };
    const v = b.engine.value(0);
    const el = b.engine.element(node, REST);

    el.run(scrub(easeTo, { ms: 200 }), { to: { x: 100 }, ms: 100 }, { time: v });
    b.clock.step(16);
    expect(read(b, node, "x", 16, REST)).toBe(0);

    // Setting v to 150 makes easeTo (ms 100) return null inside [0, 200], so scrub throws.
    expect(() => v.set(150)).toThrow(RangeError);
    expect(v.current).toBe(150);

    expect(() => b.clock.step(16)).not.toThrow();
    expect(() => v.set(180)).not.toThrow();
    expect(() => b.clock.step(16)).not.toThrow();
    expect(read(b, node, "x", 48, REST)).toBe(0);
  });

  it("blames a throwing leader rather than its follower, so the follower stays alive", () => {
    const b = bench();
    const leaderNode: Node = { name: "leader" };
    const followerNode: Node = { name: "follower" };
    const leader = b.engine.element(leaderNode, REST);
    const follower = b.engine.element(followerNode, REST);

    const throwsLater: Move<null> = (t) => {
      if (t >= 100) throw new Error("leader failed");
      return { x: t };
    };

    leader.run(throwsLater, null);
    follower.run(follow, { target: leader, offset: { x: 10 }, ms: 50 });

    b.clock.to(50);
    expect(read(b, leaderNode, "x", 50, REST)).toBe(50);
    expect(read(b, followerNode, "x", 50, REST)).toBeCloseTo(60, 1);

    expect(() => b.clock.to(100)).toThrow("leader failed");

    // Leader's run was dropped (back to rest 0), follower is still alive and tracks leader.
    expect(() => b.clock.to(150)).not.toThrow();
    expect(read(b, leaderNode, "x", 150, REST)).toBe(0);
    expect(read(b, followerNode, "x", 150, REST)).toBeCloseTo(10, 1);

    // Moving the leader again proves the follower's run was not dropped.
    leader.run(easeTo, { to: { x: 40 }, ms: 50 });
    expect(() => b.clock.to(200)).not.toThrow();
    expect(read(b, leaderNode, "x", 200, REST)).toBe(40);
    expect(read(b, followerNode, "x", 200, REST)).toBeCloseTo(50, 1);
  });

  it("makes change and stop no-ops on a dropped run", () => {
    const b = bench();
    const node: Node = { name: "dropped-handle" };
    const el = b.engine.element(node, REST);

    const handle = el.run(breaksAfter400, null);
    b.clock.to(400);
    expect(() => b.clock.step(50)).toThrow(RangeError);

    expect(() => handle.change(null)).not.toThrow();
    expect(() => handle.stop()).not.toThrow();
    expect(() => b.clock.step(50)).not.toThrow();
    expect(read(b, node, "x", 500, REST)).toBe(0);
  });

  it("draws again an element whose run was dropped after it was written in the same tick", () => {
    const b = bench();
    const leaderNode: Node = { name: "written-first" };
    const readerNode: Node = { name: "reads-the-past" };
    const leader = b.engine.element(leaderNode, REST);
    const reader = b.engine.element(readerNode, REST);

    let armed = false;
    const failsWhenArmed: Move<null> = (t) => {
      if (armed) throw new Error("leader failed");
      return { x: t };
    };
    const armsThenReads: Move<{ readonly target: { readonly id: number } }> = (
      t,
      start,
      params,
      world,
    ) => {
      if (t < 80) return { y: 0 };
      armed = true;
      world.poseOf(params.target, start.at + t);
      return null;
    };

    const v = b.engine.value(50);
    leader.run(failsWhenArmed, null, { time: v });
    reader.run(armsThenReads, { target: leader }, { at: 20 });
    b.clock.to(50);
    // Setting its value has the tick work the idle leader out.
    v.set(50);
    expect(() => b.clock.to(100)).toThrow("leader failed");

    // The idle leader was drawn at x 50 this tick before its run was dropped; the next tick draws its rest.
    expect(read(b, leaderNode, "x", 100, REST)).toBe(50);
    expect(b.clock.pending()).toBe(true);
    b.clock.step(16);
    expect(read(b, leaderNode, "x", 116, REST)).toBe(0);
  });

  it("finishes removing an element whose exit throws after it was composed in the same tick", () => {
    const clock = createManualClock(0);
    let armed = false;
    const written: Pose[] = [];
    const engine = createEngine<Node>({
      clock,
      writer: {
        write: (_node, pose) => {
          written.push(pose);
          armed = true;
        },
        detach: () => undefined,
      },
    });
    const el = engine.element({ name: "leaving" }, REST);
    armed = false;
    const exit: Move<null> = (t) => {
      if (armed && t > 0) throw new Error("exit failed");
      return { x: t };
    };
    el.remove(exit, null);
    // compose writes (which arms the exit), then moving() evaluates the exit and it throws.
    expect(() => clock.to(10)).toThrow("exit failed");
    expect(() => clock.step(16)).not.toThrow();
    expect(clock.pending()).toBe(false);
  });
});
