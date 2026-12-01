import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createManualClock,
  createTimeline,
  type Clock,
  type Engine,
  type Pose,
  type Writer,
} from "../../src/core/index.ts";
import { easeTo, follow, oscillate, springTo } from "../../src/moves/index.ts";

interface Node {
  readonly name: string;
}

const LEADER: Node = { name: "leader" };
const FOLLOWER: Node = { name: "follower" };
const MS = 1000;
const TARGET = 600;

function buildScene(engine: Engine<Node>): void {
  const leader = engine.element(LEADER, { x: 0, y: 0, opacity: 1 });
  const follower = engine.element(FOLLOWER, { x: 0, y: 0, opacity: 1 });
  leader.lane("hover", { mode: "replace", order: 2 });
  leader.lane("wobble", { mode: "add", order: 3 });

  leader.run(springTo, { to: { x: 180 } });
  leader.run(easeTo, { to: { y: 90 }, ms: 400 }, { at: 150 });
  leader.run(easeTo, { to: { opacity: 0.4 }, ms: 100 }, { lane: "hover", at: 100 });
  leader.release("hover", { ms: 200, at: 350 });
  leader.run(oscillate, { by: { y: 12 }, ms: 250 }, { lane: "wobble" });
  follower.run(follow, { target: leader, offset: { x: 20, y: -10 }, ms: 180 });
}

function lastPoses(writer: ReturnType<typeof createCollectingWriter<Node>>): {
  leader: Pose | undefined;
  follower: Pose | undefined;
} {
  return {
    leader: writer.poseAt(LEADER, Number.POSITIVE_INFINITY),
    follower: writer.poseAt(FOLLOWER, Number.POSITIVE_INFINITY),
  };
}

function playAtFps(fps: number, until: number, loop = false): ReturnType<typeof lastPoses> {
  const clock = createManualClock(0);
  const writer = createCollectingWriter<Node>(clock);
  const timeline = createTimeline({ clock, writer, ms: MS, loop, build: buildScene });
  timeline.play();
  const steps = Math.round((until * fps) / 1000);
  for (let i = 1; i <= steps; i += 1) clock.to((i * 1000) / fps);
  return lastPoses(writer);
}

describe("E28: createTimeline", () => {
  it("shows the same pose on every node at T across 60 fps, 30 fps, direct seek, seek back, and k loops", () => {
    const at60 = playAtFps(60, TARGET);
    const at30 = playAtFps(30, TARGET);

    const directClock = createManualClock(0);
    const directWriter = createCollectingWriter<Node>(directClock);
    const direct = createTimeline({
      clock: directClock,
      writer: directWriter,
      ms: MS,
      build: buildScene,
    });
    direct.seek(TARGET);
    const atDirect = lastPoses(directWriter);

    const backClock = createManualClock(0);
    const backWriter = createCollectingWriter<Node>(backClock);
    const back = createTimeline({
      clock: backClock,
      writer: backWriter,
      ms: MS,
      build: buildScene,
    });
    back.seek(900);
    back.seek(TARGET);
    const atBack = lastPoses(backWriter);

    const looped = playAtFps(60, 3 * MS + TARGET, true);

    expect(at60.leader).toBeDefined();
    expect(at60.follower).toBeDefined();
    expect(at60.leader?.x ?? 0).toBeGreaterThan(50);
    expect(at60.follower?.x ?? 0).toBeGreaterThan(50);

    expect(at30).toEqual(at60);
    expect(atDirect).toEqual(at60);
    expect(atBack).toEqual(at60);
    expect(looped).toEqual(at60);
  });

  it("detaches a node only an earlier build wrote once, and flushes at most once per show after detaches", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
      flush: () => log.push("flush"),
    };
    let buildCount = 0;
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        buildCount += 1;
        const a = engine.element("a", { x: 0 });
        a.run(easeTo, { to: { x: 100 }, ms: 400 });
        if (buildCount === 1) engine.element("orphan", { x: 0 });
      },
    });

    expect(log.filter((e) => e === "flush")).toHaveLength(1);
    expect(log[log.length - 1]).toBe("flush");
    log.length = 0;

    timeline.seek(200);
    expect(log.filter((e) => e === "flush")).toHaveLength(1);
    expect(log.filter((e) => e === "detach:orphan")).toHaveLength(0);
    log.length = 0;

    // Seeking backwards rebuilds; build 2 does not write "orphan", so it is detached once before flush.
    timeline.seek(100);
    expect(log.filter((e) => e === "detach:orphan")).toHaveLength(1);
    expect(log.filter((e) => e === "flush")).toHaveLength(1);
    expect(log.indexOf("detach:orphan")).toBeLessThan(log.indexOf("flush"));
    log.length = 0;

    // Another rebuild does not detach "orphan" again.
    timeline.seek(50);
    expect(log.filter((e) => e === "detach:orphan")).toHaveLength(0);
    expect(log.filter((e) => e === "flush")).toHaveLength(1);
  });

  it("detaches once a node the previous build wrote and the new build removes", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
    };
    let buildCount = 0;
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        buildCount += 1;
        const a = engine.element("a", { x: 0 });
        if (buildCount > 1) a.remove();
      },
    });

    timeline.seek(200);
    log.length = 0;
    timeline.seek(100);

    expect(log.filter((e) => e === "detach:a")).toHaveLength(1);
  });

  it("completes orphan detaches, flush and time update when a scene throws", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
      flush: () => log.push("flush"),
    };
    let buildCount = 0;
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        buildCount += 1;
        const good = engine.element("good", { x: 0 });
        good.run(easeTo, { to: { x: 100 }, ms: 400 });
        if (buildCount === 1) {
          engine.element("orphan", { x: 0 });
        } else {
          const bad = engine.element("bad", { x: 0 });
          bad.run((t) => {
            if (t >= 100) throw new Error("boom");
            return { x: t };
          }, {});
        }
      },
    });

    timeline.seek(200);
    log.length = 0;

    expect(() => timeline.seek(150)).toThrow("boom");
    expect(timeline.time).toBe(150);
    expect(log.filter((e) => e === "detach:orphan")).toHaveLength(1);
    expect(log.filter((e) => e === "flush")).toHaveLength(1);
    expect(log.indexOf("detach:orphan")).toBeLessThan(log.indexOf("flush"));
  });

  it("leaves one tick waiting across play, pause, play in one frame", () => {
    const base = createManualClock(0);
    let scheduledCount = 0;
    const clock: Clock = {
      now: () => base.now(),
      schedule: (tick) => {
        scheduledCount += 1;
        base.schedule(tick);
      },
    };
    const writer = createCollectingWriter<string>(base);
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        engine.element("a", { x: 0 }).run(easeTo, { to: { x: 100 }, ms: 400 });
      },
    });

    timeline.play();
    timeline.pause();
    timeline.play();

    expect(scheduledCount).toBe(1);
    expect(timeline.playing).toBe(true);

    base.step(100);
    expect(timeline.time).toBe(100);
    expect(scheduledCount).toBe(2);
  });

  it("keeps its anchor when play is called while playing", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        engine.element("a", { x: 0 }).run(easeTo, { to: { x: 100 }, ms: 400 });
      },
    });

    timeline.play();
    clock.step(100);
    clock.set(150);
    timeline.play();
    clock.to(200);

    expect(timeline.time).toBe(200);
  });

  it("stops at ms without loop, notifies listeners with playing false, and leaves the page clock idle", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const timeline = createTimeline({
      clock,
      writer,
      ms: 300,
      build: (engine) => {
        engine.element("a", { x: 0 }).run(easeTo, { to: { x: 100 }, ms: 300 });
      },
    });

    const events: { time: number; playing: boolean }[] = [];
    timeline.onTime((time) => events.push({ time, playing: timeline.playing }));

    timeline.play();
    clock.step(150);
    clock.step(200);

    expect(timeline.playing).toBe(false);
    expect(timeline.time).toBe(300);
    expect(clock.pending()).toBe(false);
    expect(events[events.length - 1]).toEqual({ time: 300, playing: false });

    // Playing again from ms without loop restarts from 0.
    timeline.play();
    expect(timeline.playing).toBe(true);
    expect(timeline.time).toBe(0);
    expect(clock.pending()).toBe(true);
  });

  it("rejects non-finite seek times and invalid ms, and clamps seek to [0, ms]", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const build = (engine: Engine<string>) => {
      engine.element("a", { x: 0 });
    };

    expect(() => createTimeline({ clock, writer, ms: 0, build })).toThrow(RangeError);
    expect(() => createTimeline({ clock, writer, ms: -10, build })).toThrow(RangeError);
    expect(() => createTimeline({ clock, writer, ms: Number.NaN, build })).toThrow(RangeError);
    expect(() => createTimeline({ clock, writer, ms: Number.POSITIVE_INFINITY, build })).toThrow(
      RangeError,
    );

    const timeline = createTimeline({ clock, writer, ms: 400, build });
    expect(() => timeline.seek(Number.NaN)).toThrow(RangeError);
    expect(() => timeline.seek(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => timeline.seek(Number.NEGATIVE_INFINITY)).toThrow(RangeError);

    timeline.seek(-50);
    expect(timeline.time).toBe(0);
    timeline.seek(999);
    expect(timeline.time).toBe(400);
  });
});
