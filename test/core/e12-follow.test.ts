import { describe, expect, it } from "vitest";
import type { Move, Pose } from "../../src/core/index.ts";
import {
  bench,
  drive,
  driveLoose,
  everyMs,
  frames,
  largestStep,
  looseBench,
  read,
  track,
  type Node,
} from "./bench.ts";
import { carry, glide, hold, shadow, slide } from "./fixtures.ts";

const REST: Pose = { x: 0, y: 0 };
const OFFSET: Pose = { x: 30, y: -10 };
const FOLLOWER_REST: Pose = { x: 30, y: -10 };

describe("E12: poseOf is what an element shows, and a follower stays on its leader", () => {
  it("poseOf gives the pose the writer was given at that time", () => {
    const b = bench();
    const leaderNode: Node = { name: "leader" };
    const spyNode: Node = { name: "spy" };
    const leader = b.engine.element(leaderNode, REST);
    leader.run(glide, { to: { x: 80, y: 20 } });
    const seen: { time: number; pose: Pose }[] = [];
    const spy: Move<null> = (t, start, _params, world) => {
      seen.push({ time: start.at + t, pose: world.poseOf(leader, start.at + t) });
      return { x: 0 };
    };
    b.engine.element(spyNode, { x: 0 }).run(spy, null);
    drive(b.clock, everyMs(1, 400));

    const sampled = seen.filter((entry) => entry.time % 50 === 0 && entry.time > 0);
    expect(sampled.length).toBeGreaterThan(5);
    expect(read(b, leaderNode, "x", 400, REST)).toBeGreaterThan(40);
    for (const { time, pose } of sampled) expect(pose).toEqual(b.writer.poseAt(leaderNode, time));
  });

  it("a follower sits exactly on its leader plus offset, through a re-aim, with no step", () => {
    const b = bench();
    const leaderNode: Node = { name: "paddle" };
    const followerNode: Node = { name: "ball" };
    const leader = b.engine.element(leaderNode, REST);
    const follower = b.engine.element(followerNode, FOLLOWER_REST);
    leader.run(glide, { to: { x: 80, y: 20 } });
    follower.run(shadow, { target: leader, offset: OFFSET });
    const ms = everyMs(0, 1200);
    drive(b.clock, ms, new Map([[300, () => leader.run(glide, { to: { x: -40, y: 50 } })]]));

    expect(read(b, leaderNode, "x", 290, REST)).toBeGreaterThan(30);
    for (const time of ms.filter((t) => t % 25 === 0)) {
      expect(read(b, followerNode, "x", time, FOLLOWER_REST)).toBe(
        read(b, leaderNode, "x", time, REST) + 30,
      );
      expect(read(b, followerNode, "y", time, FOLLOWER_REST)).toBe(
        read(b, leaderNode, "y", time, REST) - 10,
      );
    }
    expect(largestStep(track(b, followerNode, "x", ms, FOLLOWER_REST))).toBeLessThan(0.5);
  });

  it("gives equal poses whether or not frames fall between the calls", () => {
    const session = (frameTimes: readonly number[]): Pose[] => {
      const b = looseBench();
      const leaderNode: Node = { name: "leader" };
      const followerNode: Node = { name: "follower" };
      const leader = b.engine.element(leaderNode, REST);
      const follower = b.engine.element(followerNode, FOLLOWER_REST);
      const travel = leader.run(glide, { to: { x: 60 } });
      driveLoose(
        b.clock,
        frameTimes,
        new Map([
          [
            40.2,
            () => follower.run(carry, { target: leader, offset: OFFSET, ms: 300 }, { at: 120.5 }),
          ],
          [130.7, () => travel.change({ to: { x: -20 } })],
          [200.3, () => leader.run(hold, { pose: { y: 15 } }, { lane: "lift" })],
        ]),
      );
      return [100, 200, 300, 400, 600, 900].map((time) => ({
        x: read(b, followerNode, "x", time, FOLLOWER_REST),
        y: read(b, followerNode, "y", time, FOLLOWER_REST),
      }));
    };
    const samples = [100, 200, 300, 400, 600, 900];
    const plain = session([...frames(60, 900), ...samples]);
    const extra = session([...frames(60, 900), ...samples, 121, 131, 201, 421]);

    expect(plain[2]?.y).toBe(5);
    expect(extra).toEqual(plain);
  });

  it("rests a finished follower at the same pose at any frame rate", () => {
    const rest = (frameTimes: readonly number[]): Pose | undefined => {
      const b = bench();
      const leaderNode: Node = { name: "leader" };
      const followerNode: Node = { name: "follower" };
      const leader = b.engine.element(leaderNode, REST);
      const follower = b.engine.element(followerNode, FOLLOWER_REST);
      leader.run(glide, { to: { x: 90 } });
      follower.run(carry, { target: leader, offset: OFFSET, ms: 333.3 });
      drive(b.clock, frameTimes);
      return b.writer.poseAt(followerNode, 2000);
    };
    const at60 = rest(frames(60, 2000));
    const at144 = rest(frames(144, 2000));

    expect(at60?.x).toBeGreaterThan(50);
    expect(at144).toEqual(at60);
  });

  it("rests a finished follower the same when its leader changes between frames", () => {
    const rest = (frameTimes: readonly number[]): Pose | undefined => {
      const b = looseBench();
      const leaderNode: Node = { name: "leader" };
      const followerNode: Node = { name: "follower" };
      const leader = b.engine.element(leaderNode, REST);
      const follower = b.engine.element(followerNode, FOLLOWER_REST);
      const travel = leader.run(glide, { to: { x: 90 } });
      follower.run(carry, { target: leader, offset: OFFSET, ms: 340 });
      driveLoose(b.clock, frameTimes, new Map([[345.5, () => travel.change({ to: { x: -60 } })]]));
      return b.writer.poseAt(followerNode, 1000);
    };
    const plain = rest(frames(60, 1000));
    const early = rest([...frames(60, 1000), 341]);

    expect(plain?.x).toBeGreaterThan(50);
    expect(plain).toEqual(early);
  });

  it("refuses a follow loop from run, and leaves the earlier runs moving", () => {
    const b = bench();
    const aNode: Node = { name: "a" };
    const bNode: Node = { name: "b" };
    const a = b.engine.element(aNode, REST);
    const other = b.engine.element(bNode, REST);
    other.run(glide, { to: { x: 50 } });
    a.run(shadow, { target: other, offset: { x: 0, y: 0 } });

    expect(() => other.run(shadow, { target: a, offset: { x: 0, y: 0 } })).toThrow(RangeError);
    drive(b.clock, everyMs(0, 300));
    expect(read(b, bNode, "x", 300, REST)).toBeGreaterThan(20);
    expect(read(b, aNode, "x", 300, REST)).toBe(read(b, bNode, "x", 300, REST));
  });

  it("throws when a move reads a time older than the engine keeps", () => {
    const b = bench();
    const leader = b.engine.element({ name: "leader" }, REST);
    leader.run(glide, { to: { x: 50 } });
    drive(b.clock, everyMs(0, 100));
    const late: Move<null> = (t, start, _params, world) => ({
      x: world.poseOf(leader, start.at + t - 50).x ?? 0,
    });

    expect(() => b.engine.element({ name: "late" }, { x: 0 }).run(late, null)).toThrow(RangeError);
  });

  it("settles a follower's scheduled move before a leader lane change even without a frame between", () => {
    const session = (frameTimes: readonly number[]): number => {
      const b = looseBench();
      const leader = b.engine.element({ name: "leader" }, REST);
      const followerNode: Node = { name: "follower" };
      const follower = b.engine.element(followerNode, REST);
      leader.lane("boost", { mode: "add", order: 1, weight: 1 });
      leader.run(glide, { to: { x: 40 } });
      leader.run(hold, { pose: { x: 50 } }, { lane: "boost" });
      follower.run(shadow, { target: leader, offset: { x: 0, y: 0 } });
      follower.run(glide, { to: { x: 200 } }, { at: 150 });
      driveLoose(
        b.clock,
        frameTimes,
        new Map([[200, () => leader.lane("boost", { mode: "add", order: 1, weight: 0 })]]),
      );
      return read(b, followerNode, "x", 300, REST);
    };
    const withMiddle = session([160, 300]);
    const withoutMiddle = session([300]);
    expect(withMiddle).toBeGreaterThan(100);
    expect(withoutMiddle).toBe(withMiddle);
  });

  it("relearns a follower's scheduled move when its leader changes at that time after a frame", () => {
    const session = (frameTimes: readonly number[]): number => {
      const b = looseBench();
      const leader = b.engine.element({ name: "leader" }, REST);
      const followerNode: Node = { name: "follower" };
      const follower = b.engine.element(followerNode, REST);
      leader.run(glide, { to: { x: 40 } });
      follower.run(shadow, { target: leader, offset: { x: 0, y: 0 } });
      follower.run(glide, { to: { x: 200 } }, { at: 200 });
      driveLoose(
        b.clock,
        frameTimes,
        new Map([[200, () => leader.run(hold, { pose: { x: 100 } })]]),
      );
      return read(b, followerNode, "x", 300, REST);
    };
    const withFrameAt200 = session([200, 300]);
    const withoutFrameAt200 = session([300]);
    expect(withoutFrameAt200).toBeGreaterThan(120);
    expect(withFrameAt200).toBe(withoutFrameAt200);
  });

  it("composes a follower through the tick where its earlier-created leader finishes leaving", () => {
    const restAt = (frameTimes: readonly number[]): Pose | undefined => {
      const b = bench();
      const leaderNode: Node = { name: "leader" };
      const followerNode: Node = { name: "follower" };
      const leader = b.engine.element(leaderNode, REST);
      const follower = b.engine.element(followerNode, FOLLOWER_REST);
      leader.run(glide, { to: { x: 60 } });
      leader.remove(slide, { to: { x: 80 }, ms: 200 });
      follower.run(carry, { target: leader, offset: OFFSET, ms: 200 });
      drive(b.clock, frameTimes);
      return b.writer.poseAt(followerNode, 400);
    };
    const at60 = restAt(frames(60, 400));
    const at1Ms = restAt(everyMs(0, 400));
    expect(at60).toEqual({ x: 110, y: -10 });
    expect(at1Ms).toEqual({ x: 110, y: -10 });
  });

  it("rolls back a change that introduces a follow loop, refuses self-follow, and allows a diamond", () => {
    const b = bench();
    const aNode: Node = { name: "a" };
    const bNode: Node = { name: "b" };
    const cNode: Node = { name: "c" };
    const a = b.engine.element(aNode, REST);
    const other = b.engine.element(bNode, REST);
    const third = b.engine.element(cNode, REST);
    third.run(glide, { to: { x: 80 } });
    const run = a.run(shadow, { target: third, offset: { x: 0, y: 0 } });
    other.run(shadow, { target: a, offset: { x: 0, y: 0 } });

    expect(() => a.run(shadow, { target: a, offset: { x: 0, y: 0 } })).toThrow(RangeError);
    drive(b.clock, everyMs(0, 100));
    expect(() => run.change({ target: other, offset: { x: 0, y: 0 } })).toThrow(RangeError);
    drive(b.clock, everyMs(101, 300));
    expect(read(b, cNode, "x", 300, REST)).toBeGreaterThan(20);
    expect(read(b, aNode, "x", 300, REST)).toBe(read(b, cNode, "x", 300, REST));
    expect(read(b, bNode, "x", 300, REST)).toBe(read(b, cNode, "x", 300, REST));

    const diamond: Move<null> = (t, start, _params, world) => {
      const p1 = world.poseOf(a, start.at + t);
      const p2 = world.poseOf(third, start.at + t);
      return { x: ((p1.x ?? 0) + (p2.x ?? 0)) / 2 };
    };
    const dNode: Node = { name: "d" };
    const d = b.engine.element(dNode, { x: 0 });
    d.run(diamond, null);
    drive(b.clock, everyMs(301, 400));
    expect(read(b, dNode, "x", 400, { x: 0 })).toBe(read(b, cNode, "x", 400, REST));
  });
});
