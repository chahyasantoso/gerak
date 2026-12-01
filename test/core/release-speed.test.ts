import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createManualClock,
  type Move,
  type Pose,
  type Start,
} from "../../src/core/index.ts";
import { follow as followMove, springTo, type SpringToParams } from "../../src/moves/index.ts";
import { record, replay } from "../../src/tools/index.ts";
import { bench, drive, frames, type Node } from "./bench.ts";

const REST: Pose = { x: 0, y: 0 };

const trackX: Move<{ readonly until?: number }> = (t, _start, { until }) =>
  until !== undefined && t > until ? null : { x: t };

function captureSpring(onStart: (start: Start) => void): Move<SpringToParams> {
  return (t, start, params, world) => {
    if (t === 0) onStart(start);
    return springTo(t, start, params, world);
  };
}

describe("E34: release speed and start sample for value-driven runs", () => {
  it("reads speed 2000 when set every 16 ms climbing 2 units per ms", () => {
    const b = bench();
    const drag = b.engine.value(0);
    for (const t of [16, 32, 48, 64, 80]) {
      b.clock.to(t);
      drag.set(t * 2);
    }

    expect(drag.speed).toBe(2000);
    b.clock.to(88);
    expect(drag.speed).toBe(2000);
  });

  it("starts a springTo 8 ms after the last set at the value's speed in start.speed", () => {
    const b = bench();
    const node: Node = { name: "card" };
    const drag = b.engine.value(0);
    const el = b.engine.element(node, REST);
    el.run(trackX, {}, { time: drag });
    for (const t of [16, 32, 48, 64, 80]) {
      b.clock.to(t);
      drag.set(t * 2);
    }

    b.clock.to(88);
    let captured: Start | undefined;
    el.run(
      captureSpring((s) => {
        captured = s;
      }),
      { to: { x: 300 } },
    );

    expect(captured?.pose.x).toBe(160);
    expect(captured?.speed.x).toBeCloseTo(2000, 6);
  });

  it("reads 0 and starts at rest after being held still for 150 ms", () => {
    const b = bench();
    const node: Node = { name: "still" };
    const drag = b.engine.value(0);
    const el = b.engine.element(node, REST);
    el.run(trackX, {}, { time: drag });
    for (const t of [16, 32, 48, 64, 80]) {
      b.clock.to(t);
      drag.set(t * 2);
    }

    b.clock.to(230);
    expect(drag.speed).toBe(0);
    let captured: Start | undefined;
    el.run(
      captureSpring((s) => {
        captured = s;
      }),
      { to: { x: 300 } },
    );

    expect(captured?.pose.x).toBe(160);
    expect(captured?.speed.x).toBe(0);
  });

  it("reads 0 on a single set after 200 ms of stillness", () => {
    const b = bench();
    const drag = b.engine.value(0);
    for (const t of [16, 32, 48, 64, 80]) {
      b.clock.to(t);
      drag.set(t * 2);
    }

    b.clock.to(280);
    drag.set(200);
    expect(drag.speed).toBe(0);
  });

  it("starts without a spike when a set ends a value run and a takeover starts at the same time", () => {
    const b = bench();
    const node: Node = { name: "ended" };
    const drag = b.engine.value(0);
    const el = b.engine.element(node, REST);
    el.run(trackX, { until: 100 }, { time: drag });
    for (const t of [16, 32, 48]) {
      b.clock.to(t);
      drag.set(t * 2);
    }

    b.clock.to(64);
    drag.set(101);
    let captured: Start | undefined;
    el.run(
      captureSpring((s) => {
        captured = s;
      }),
      { to: { x: 200 } },
    );

    expect(captured?.pose.x).toBe(96);
    expect(captured?.speed.x).toBe(0);
  });

  it("hands over a follower of a value-driven leader at the leader's speed", () => {
    const b = bench();
    const leaderNode: Node = { name: "leader" };
    const followerNode: Node = { name: "follower" };
    const drag = b.engine.value(0);
    const leader = b.engine.element(leaderNode, REST);
    const follower = b.engine.element(followerNode, REST);
    leader.run(trackX, {}, { time: drag });
    follower.run(followMove, { target: leader, ms: 0 });
    for (const t of [16, 32, 48, 64, 80]) {
      b.clock.to(t);
      drag.set(t * 2);
    }

    b.clock.to(88);
    let captured: Start | undefined;
    follower.run(
      captureSpring((s) => {
        captured = s;
      }),
      { to: { x: 300 } },
    );

    expect(captured?.pose.x).toBe(160);
    expect(captured?.speed.x).toBeCloseTo(2000, 6);
  });

  it("replays a recorded drag and release identically", () => {
    const b = bench();
    const recording = record(b.engine);
    const node: Node = { name: "dragged" };
    const drag = b.engine.value(0);
    const el = b.engine.element(node, REST);
    el.run(trackX, {}, { time: drag });
    const times = frames(60, 600);
    const actions = new Map<number, () => void>([
      [16, () => drag.set(32)],
      [32, () => drag.set(64)],
      [48, () => drag.set(96)],
      [64, () => drag.set(128)],
      [80, () => drag.set(160)],
      [88, () => el.run(springTo, { to: { x: 300 } })],
    ]);
    drive(b.clock, times, actions);
    recording.stop();

    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.poseAt(node, 110)?.x).toBeGreaterThan(180);
    expect(writer.writes).toEqual(b.writer.writes);
  });
});
