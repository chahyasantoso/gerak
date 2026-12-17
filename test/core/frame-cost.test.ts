import { describe, expect, it } from "vitest";
import type { Element, Move, Pose } from "../../src/core/index.ts";
import { bench, type Node } from "./bench.ts";
import { glide, shadow } from "./fixtures.ts";

/** `move`, counting each call in `calls.n`. */
function counted<P>(move: Move<P>, calls: { n: number }): Move<P> {
  return (t, start, params, world) => {
    calls.n += 1;
    return move(t, start, params, world);
  };
}

describe("a frame reads each element a bounded number of times", () => {
  it("a chain of 30 followers costs each link a few reads per frame, not one per link behind it", () => {
    const b = bench();
    const calls = { n: 0 };
    let leader: Element<Node> = b.engine.element({ name: "lead" }, { x: 0, y: 0 });
    leader.run(counted(glide, calls), { to: { x: 300, y: 40 } });
    for (let i = 0; i < 30; i += 1) {
      const next = b.engine.element({ name: `link ${i}` }, { x: 0, y: 0 });
      next.run(counted(shadow, calls), { target: leader, offset: { x: 4 } });
      leader = next;
    }
    b.clock.step(16);
    calls.n = 0;
    b.clock.step(16);
    expect(calls.n).toBeLessThanOrEqual(31 * 3);
  });
});

describe("what a frame remembers never outlives a call", () => {
  it("a frame drawn again at the time of a call shows the follower on the re-aimed leader", () => {
    const b = bench();
    const leaderNode: Node = { name: "leader" };
    const followerNode: Node = { name: "follower" };
    const leader = b.engine.element(leaderNode, { x: 0, y: 0 });
    leader.run(glide, { to: { x: 80, y: 20 } });
    b.engine.element(followerNode, { x: 0, y: 0 }).run(shadow, {
      target: leader,
      offset: { x: 30 },
    });
    b.clock.to(100);
    leader.run(glide, { to: { x: -40, y: 50 }, w: 40 });
    b.clock.set(130);
    b.engine.draw();
    b.engine.draw();
    const lead: Pose | undefined = b.writer.poseAt(leaderNode, 130);
    const follower: Pose | undefined = b.writer.poseAt(followerNode, 130);
    expect(follower?.x).toBe((lead?.x ?? Number.NaN) + 30);
    expect(follower?.y).toBe(lead?.y);
  });

  it("a set of the leader's value at a frame's time reaches its follower in a frame drawn then", () => {
    const b = bench();
    const leaderNode: Node = { name: "leader" };
    const followerNode: Node = { name: "follower" };
    const progress = b.engine.value(0);
    const leader = b.engine.element(leaderNode, { x: 0 });
    const toX: Move<null> = (t) => ({ x: t * 2 });
    leader.run(toX, null, { time: progress });
    b.engine.element(followerNode, { x: 0, y: 0 }).run(shadow, {
      target: leader,
      offset: { x: 0 },
    });
    b.clock.to(50);
    progress.set(25);
    b.engine.draw();
    expect(b.writer.poseAt(leaderNode, 50)?.x).toBe(50);
    expect(b.writer.poseAt(followerNode, 50)?.x).toBe(50);
  });
});
