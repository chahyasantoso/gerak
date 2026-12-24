import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createManualClock,
  type Move,
  type Pose,
} from "../../src/core/index.ts";
import { createHand } from "../../src/moves/index.ts";
import { record, replay } from "../../src/tools/index.ts";
import { bench, drive, driveLoose, frames, looseBench, type Node } from "../core/bench.ts";
import { fade, follow, glide, shadow, shake, slide } from "../core/fixtures.ts";

const REST: Pose = { x: 0, y: 0, opacity: 1 };

describe("E7: replaying recorded calls on a fresh engine with a manual clock gives the same frames", () => {
  it("records a scripted session, replays it, and every frame matches", () => {
    const b = bench();
    const recording = record(b.engine);
    const card: Node = { name: "card" };
    const chip: Node = { name: "chip" };
    const times = frames(60, 1200);
    const el = b.engine.element(card, REST);
    el.lane("wobble", { mode: "add" });
    const run = el.run(glide, { to: { x: 80 } });
    el.run(shake, { amp: 6, period: 250 }, { lane: "wobble" });
    const weight = b.engine.value(1);
    const other = b.engine.element(chip, REST);
    other.lane("lift", { mode: "replace", order: 1, weight });
    other.run(slide, { to: { y: 30 }, ms: 300 }, { at: 200, lane: "lift" });
    drive(
      b.clock,
      times,
      new Map([
        [times[30] ?? 500, () => run.change({ to: { x: 20 } })],
        [times[40] ?? 667, () => weight.set(0.5)],
        [times[50] ?? 833, () => el.remove(fade, { ms: 200 })],
      ]),
    );
    recording.stop();

    expect(recording.calls.length).toBeGreaterThanOrEqual(10);
    expect(b.writer.writes.length).toBeGreaterThan(50);

    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.writes).toEqual(b.writer.writes);
    expect(writer.detached).toEqual(b.writer.detached);
  });

  it("replays a follower on its leader, through the leader's re-aim", () => {
    const b = looseBench();
    const recording = record(b.engine);
    const paddle: Node = { name: "paddle" };
    const ball: Node = { name: "ball" };
    const leader = b.engine.element(paddle, REST);
    const follower = b.engine.element(ball, { x: 0, y: -20, opacity: 1 });
    const travel = leader.run(glide, { to: { x: 90 } });
    const times = frames(60, 800);
    driveLoose(
      b.clock,
      times,
      new Map([
        [30.5, () => follower.run(shadow, { target: leader, offset: { x: 0, y: -20 } })],
        [250.2, () => travel.change({ to: { x: -30 } })],
      ]),
    );
    recording.stop();

    expect(b.writer.writes.filter((w) => w.node === ball).length).toBeGreaterThan(20);
    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.writes).toEqual(b.writer.writes);
  });

  it("replays calls made between frames, and skips a call whose move threw", () => {
    const b = looseBench();
    const recording = record(b.engine);
    const card: Node = { name: "card" };
    const el = b.engine.element(card, REST);
    const scrub = b.engine.value(0);
    const broken: Move<null> = () => {
      throw new Error("boom");
    };
    const times = frames(60, 600);
    driveLoose(
      b.clock,
      times,
      new Map([
        [10.5, () => el.run(glide, { to: { x: 80 } })],
        [
          40.2,
          () => {
            expect(() => el.run(broken, null)).toThrow("boom");
          },
        ],
        [55.1, () => el.run(follow, { until: 500 }, { lane: "scrub", time: scrub })],
        [70.7, () => scrub.set(30)],
        [300.3, () => el.remove(fade, { ms: 100 })],
      ]),
    );
    recording.stop();

    expect(b.writer.writes.length).toBeGreaterThan(20);
    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.writes).toEqual(b.writer.writes);
    expect(writer.detached).toEqual(b.writer.detached);
  });

  it("replays a drag, its throw and its curved way back identically", () => {
    const b = bench();
    const recording = record(b.engine);
    const card: Node = { name: "card" };
    const hand = createHand(b.engine, b.engine.element(card, REST));
    const times = frames(60, 1500);
    drive(
      b.clock,
      times,
      new Map([
        [40, () => hand.grab()],
        [90, () => hand.move(30, -10)],
        [130, () => hand.move(80, -30)],
        [140, () => hand.drop()],
      ]),
    );
    recording.stop();

    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.poseAt(card, 200)?.x).toBeGreaterThan(80);
    expect(writer.poseAt(card, 1400)?.x).toBe(REST.x);
    expect(writer.writes).toEqual(b.writer.writes);
  });

  it("replays a scheduled lane release with `at` identically", () => {
    const b = bench();
    const recording = record(b.engine);
    const card: Node = { name: "card" };
    const el = b.engine.element(card, REST);
    el.lane("lift", { mode: "replace", order: 1 });
    el.run(slide, { to: { y: 40 }, ms: 100 }, { lane: "lift" });
    el.release("lift", { ms: 150, at: 600 });
    const times = frames(60, 1000);
    drive(b.clock, times);
    recording.stop();

    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.poseAt(card, 500)?.y).toBe(40);
    expect(writer.poseAt(card, 750)?.y).toBe(0);
    expect(writer.writes).toEqual(b.writer.writes);
    expect(writer.flushes).toEqual(b.writer.flushes);
  });

  it("replays a smoothed value driving a run and a lane weight identically", () => {
    const b = bench();
    const recording = record(b.engine);
    const card: Node = { name: "smoothed-card" };
    const source = b.engine.value(0);
    const smoothed = b.engine.smooth(source, { stiffness: 180, damping: 24 });
    const weightSource = b.engine.value(0);
    const weight = b.engine.smooth(weightSource);
    const el = b.engine.element(card, REST);
    el.run((t) => ({ x: t }), null, { time: smoothed });
    el.lane("lift", { mode: "add", weight });
    el.run(() => ({ y: 50 }), null, { lane: "lift", time: b.engine.value(0) });
    const times = frames(60, 800);
    drive(
      b.clock,
      times,
      new Map([
        [times[3] ?? 50, () => source.set(100)],
        [times[10] ?? 167, () => weightSource.set(1)],
        [times[18] ?? 300, () => source.set(40)],
      ]),
    );
    recording.stop();

    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.writes.length).toBeGreaterThan(20);
    expect(writer.writes).toEqual(b.writer.writes);
    expect(writer.flushes).toEqual(b.writer.flushes);
  });

  it("E78: replays a jump set and an element cut to the same poses and cuts", () => {
    const b = bench();
    const recording = record(b.engine);
    const a: Node = { name: "jumped" };
    const c: Node = { name: "cut" };
    const source = b.engine.value(0);
    const smoothed = b.engine.smooth(source);
    const elA = b.engine.element(a, REST);
    const elC = b.engine.element(c, REST);
    elA.run((t) => ({ x: t }), null, { time: smoothed });
    const times = frames(60, 200);
    drive(
      b.clock,
      times,
      new Map([
        [times[2] ?? 33, () => source.set(500, { jump: true })],
        [
          times[4] ?? 67,
          () => {
            elC.cut();
            elC.run(() => ({ x: 300 }), null);
          },
        ],
      ]),
    );
    recording.stop();

    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.writes).toEqual(b.writer.writes);
    expect(writer.cuts).toEqual(b.writer.cuts);
    expect(writer.cuts.length).toBe(2);
  });
});
