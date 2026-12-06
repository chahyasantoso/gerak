import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  createTimeline,
  type Call,
  type Engine,
  type Move,
  type Pose,
  type Start,
} from "../../src/core/index.ts";
import { createSmoothState, createValueState, setValue, valueAt } from "../../src/core/value.ts";
import { springTo, type SpringToParams } from "../../src/moves/index.ts";
import {
  SPRING_DAMPING,
  SPRING_STIFFNESS,
  spring,
  springLanding,
} from "../../src/moves/math/spring.ts";
import { bench, read, type Node } from "./bench.ts";

const REST: Pose = { x: 0 };

const trackX: Move<null> = (t) => ({ x: t });

function captureSpring(onStart: (start: Start) => void): Move<SpringToParams> {
  return (t, start, params, world) => {
    if (t === 0) onStart(start);
    return springTo(t, start, params, world);
  };
}

describe("E39: engine.smooth", () => {
  it("matches the closed-form spring from its source's sets at every time", () => {
    const b = bench();
    const source = b.engine.value(10);
    const smoothed = b.engine.smooth(source);
    const options = { stiffness: SPRING_STIFFNESS, damping: SPRING_DAMPING };

    expect(smoothed.current).toBe(10);
    expect(smoothed.speed).toBe(0);

    b.clock.to(50);
    source.set(110);
    for (const dt of [0, 16, 50, 120, 250]) {
      b.clock.to(50 + dt);
      const expected = spring(-100, 0, dt / 1000, options);
      expect(smoothed.current).toBeCloseTo(110 + expected.offset, 10);
      expect(smoothed.speed).toBeCloseTo(expected.speed, 10);
    }
  });

  it("keeps current and speed continuous across a source set mid-travel", () => {
    const b = bench();
    const options = { stiffness: 200, damping: 20 };
    const source = b.engine.value(0);
    const smoothed = b.engine.smooth(source, options);

    source.set(100);
    b.clock.to(120);
    const beforeCurrent = smoothed.current;
    const beforeSpeed = smoothed.speed;
    expect(beforeCurrent).toBeGreaterThan(10);
    expect(beforeSpeed).toBeGreaterThan(0);

    source.set(40);
    expect(smoothed.current).toBe(beforeCurrent);
    expect(smoothed.speed).toBe(beforeSpeed);

    b.clock.to(150);
    const expected = spring(beforeCurrent - 40, beforeSpeed, 30 / 1000, options);
    expect(smoothed.current).toBeCloseTo(40 + expected.offset, 10);
    expect(smoothed.speed).toBeCloseTo(expected.speed, 10);
  });

  it("lands exactly on the last number with speed 0 at landing time", () => {
    const b = bench();
    const options = { stiffness: SPRING_STIFFNESS, damping: SPRING_DAMPING };
    const source = b.engine.value(0);
    const smoothed = b.engine.smooth(source, options);

    b.clock.to(20);
    source.set(100);
    const lands = 20 + springLanding(-100, 0, options);

    b.clock.to(lands - 1);
    expect(smoothed.speed).not.toBe(0);

    b.clock.to(lands);
    expect(smoothed.current).toBe(100);
    expect(smoothed.speed).toBe(0);

    b.clock.to(lands + 500);
    expect(smoothed.current).toBe(100);
    expect(smoothed.speed).toBe(0);
  });

  it("reads the same on a 16 ms clock, a 33 ms clock and a straight jump", () => {
    const sample = (step: number | undefined): { current: number; speed: number; x: number } => {
      const b = bench();
      const node: Node = { name: "box" };
      const source = b.engine.value(0);
      const smoothed = b.engine.smooth(source);
      b.engine.element(node, REST).run(trackX, null, { time: smoothed });
      source.set(100);
      if (step === undefined) {
        b.clock.to(120);
        source.set(30);
        b.clock.to(240);
      } else {
        for (let t = step; t < 120; t += step) b.clock.to(t);
        b.clock.to(120);
        source.set(30);
        for (let t = 120 + step; t < 240; t += step) b.clock.to(t);
        b.clock.to(240);
      }
      return { current: smoothed.current, speed: smoothed.speed, x: read(b, node, "x", 240, REST) };
    };

    const at16 = sample(16);
    const at33 = sample(33);
    const straight = sample(undefined);

    expect(at16).toEqual(straight);
    expect(at33).toEqual(straight);
  });

  it("leaves speed 0 and the clock idle when two sets at one time return it to where it was", () => {
    const b = bench();
    const node: Node = { name: "idle" };
    const source = b.engine.value(0);
    const smoothed = b.engine.smooth(source);
    b.engine.element(node, REST).run(trackX, null, { time: smoothed });

    b.clock.to(50);
    expect(b.clock.pending()).toBe(false);

    source.set(100);
    source.set(0);
    expect(smoothed.current).toBe(0);
    expect(smoothed.speed).toBe(0);

    b.clock.to(51);
    expect(b.clock.pending()).toBe(false);
    expect(read(b, node, "x", 51, REST)).toBe(0);

    // A number and a far one do not round back to the first through the dropped segment.
    const far = b.engine.value(0.1);
    const near = b.engine.smooth(far);
    far.set(1e9);
    far.set(0.1);
    expect(near.current).toBe(0.1);
    expect(near.speed).toBe(0);
  });

  it("keeps ticks coming until landing for a run and a weighted lane, then goes idle; a stopped run goes idle", () => {
    const options = { stiffness: SPRING_STIFFNESS, damping: SPRING_DAMPING };
    const landing = springLanding(-100, 0, options);

    // Run on smoothed value
    {
      const b = bench();
      const source = b.engine.value(0);
      const smoothed = b.engine.smooth(source, options);
      b.engine.element({ name: "run" }, REST).run(trackX, null, { time: smoothed });
      b.clock.to(16);
      expect(b.clock.pending()).toBe(false);

      source.set(100);
      b.clock.to(16 + landing / 2);
      expect(b.clock.pending()).toBe(true);

      b.clock.to(16 + landing);
      expect(b.clock.pending()).toBe(false);
    }

    // Lane weighted by smoothed value
    {
      const b = bench();
      const source = b.engine.value(0);
      const smoothed = b.engine.smooth(source, options);
      const el = b.engine.element({ name: "weighted" }, REST);
      el.lane("lift", { mode: "add", weight: smoothed });
      el.run(() => ({ x: 50 }), null, { lane: "lift", time: b.engine.value(0) });
      b.clock.to(16);
      expect(b.clock.pending()).toBe(false);

      source.set(1);
      const weightLanding = springLanding(-1, 0, options);
      b.clock.to(16 + weightLanding / 2);
      expect(b.clock.pending()).toBe(true);

      b.clock.to(16 + weightLanding);
      expect(b.clock.pending()).toBe(false);
    }

    // Stopped run on smoothed value goes idle even while smoothed value is still settling
    {
      const b = bench();
      const source = b.engine.value(0);
      const smoothed = b.engine.smooth(source, options);
      const run = b.engine.element({ name: "stopped" }, REST).run(trackX, null, { time: smoothed });
      b.clock.to(16);
      source.set(100);
      b.clock.to(50);
      expect(b.clock.pending()).toBe(true);

      run.stop();
      b.clock.to(51);
      expect(b.clock.pending()).toBe(false);
    }
  });

  it("hands over to springTo at the smoothed value's speed 1 ms and 0.2 ms after a source set", () => {
    for (const dt of [1, 0.2]) {
      const b = bench();
      const node: Node = { name: `takeover-${dt}` };
      const source = b.engine.value(0);
      const smoothed = b.engine.smooth(source);
      const el = b.engine.element(node, REST);
      el.run(trackX, null, { time: smoothed });

      b.clock.to(50);
      source.set(100);
      b.clock.to(50 + dt);

      const expectedPose = smoothed.current;
      const expectedSpeed = smoothed.speed;
      expect(expectedSpeed).toBeGreaterThan(0);

      let captured: Start | undefined;
      el.run(
        captureSpring((s) => {
          captured = s;
        }),
        { to: { x: 200 } },
      );

      expect(captured?.pose.x).toBeCloseTo(expectedPose, 10);
      expect(captured?.speed.x).toBeCloseTo(expectedSpeed, 6);
    }
  });

  it("throws a RangeError naming scrub once and drops the run when a move on it returns null", () => {
    const b = bench();
    const node: Node = { name: "bad" };
    const source = b.engine.value(0);
    const smoothed = b.engine.smooth(source);
    const ending: Move<null> = (t) => (t > 50 ? null : { x: t });
    b.engine.element(node, REST).run(ending, null, { time: smoothed });

    b.clock.to(16);
    source.set(100);

    let thrown: unknown;
    for (let t = 32; t <= 400; t += 16) {
      try {
        b.clock.to(t);
      } catch (error) {
        if (thrown !== undefined) throw new Error("expected only one throw");
        thrown = error;
      }
    }

    expect(thrown).toBeInstanceOf(RangeError);
    if (thrown instanceof RangeError) expect(thrown.message).toMatch(/scrub/i);
    // Run was dropped, so element returned to rest.
    expect(read(b, node, "x", 400, REST)).toBe(0);
  });

  it("keeps its segments bounded over 10 000 sets", () => {
    const source = createValueState(0, 0);
    const smoothed = createSmoothState(1, source, 0, {
      stiffness: SPRING_STIFFNESS,
      damping: SPRING_DAMPING,
    });

    for (let i = 1; i <= 10_000; i += 1) setValue(source, i, i, i - 200);

    expect(smoothed.segments.length).toBeLessThanOrEqual(205);
    expect(valueAt(smoothed, 10_000)).toBeGreaterThan(9_000);
  });

  it("shows the same poses in a timeline playing at 60 fps, 30 fps, and seeking forward and back", () => {
    const BOX: Node = { name: "box" };
    const build = (engine: Engine<Node>): void => {
      const source = engine.value(0);
      const smoothed = engine.smooth(source);
      engine.element(BOX, REST).run(trackX, null, { time: smoothed });
      source.set(100);
    };

    const playAtFps = (fps: number, until: number): Pose | undefined => {
      const clock = createManualClock(0);
      const writer = createCollectingWriter<Node>(clock);
      const timeline = createTimeline({ clock, writer, ms: 1000, build });
      timeline.play();
      const steps = Math.round((until * fps) / 1000);
      for (let i = 1; i <= steps; i += 1) clock.to((i * 1000) / fps);
      return writer.poseAt(BOX, Number.POSITIVE_INFINITY);
    };

    const at60 = playAtFps(60, 200);
    const at30 = playAtFps(30, 200);

    const seekClock = createManualClock(0);
    const seekWriter = createCollectingWriter<Node>(seekClock);
    const timeline = createTimeline({ clock: seekClock, writer: seekWriter, ms: 1000, build });
    timeline.seek(200);
    const atForward = seekWriter.poseAt(BOX, Number.POSITIVE_INFINITY);

    timeline.seek(600);
    timeline.seek(200);
    const atBack = seekWriter.poseAt(BOX, Number.POSITIVE_INFINITY);

    expect(at60?.x).toBeGreaterThan(50);
    expect(at30).toEqual(at60);
    expect(atForward).toEqual(at60);
    expect(atBack).toEqual(at60);
  });

  it("throws before emitting any call for bad options, a foreign source, or a smoothed source", () => {
    const b = bench();
    const other = bench();
    const source = b.engine.value(0);
    const smoothed = b.engine.smooth(source);
    const foreign = other.engine.value(0);

    const calls: Call<Node>[] = [];
    b.engine.onCall((call) => {
      calls.push(call);
    });

    for (const bad of [
      { stiffness: 0 },
      { stiffness: -10 },
      { stiffness: Number.NaN },
      { stiffness: Number.POSITIVE_INFINITY },
      { damping: 0 },
      { damping: -5 },
      { damping: Number.NaN },
      { damping: Number.POSITIVE_INFINITY },
    ])
      expect(() => b.engine.smooth(source, bad)).toThrow(RangeError);

    expect(() => b.engine.smooth(foreign)).toThrow(TypeError);
    expect(() => Reflect.apply(b.engine.smooth, b.engine, [smoothed])).toThrow(TypeError);
    expect(calls).toEqual([]);
    // Ids so far: the source 0, the smoothed value 1; a refused smooth takes none.
    expect(b.engine.element({ name: "next" }, REST).id).toBe(2);
  });

  it("refuses a change whose move returns null for the smoothed number, keeping the run", () => {
    const b = bench();
    const node: Node = { name: "changed" };
    const source = b.engine.value(80);
    const smoothed = b.engine.smooth(source);
    const until: Move<{ readonly until: number }> = (t, _start, params) =>
      t > params.until ? null : { x: t };
    const run = b.engine.element(node, REST).run(until, { until: 100 }, { time: smoothed });
    b.clock.to(16);
    expect(() => run.change({ until: 50 })).toThrow(/scrub/);
    b.clock.to(32);
    expect(read(b, node, "x", 32, REST)).toBe(80);
  });
});

describe("E78: jump and cut", () => {
  it("lands smoothed followers at speed 0 on set(v, { jump: true }), resets value speed, and starts next clock run from rest", () => {
    const b = bench();
    const node: Node = { name: "box" };
    const source = b.engine.value(0);
    const smoothed = b.engine.smooth(source);
    const el = b.engine.element(node, REST);
    el.run(trackX, null, { time: smoothed });

    b.clock.to(16);
    source.set(0);
    b.clock.to(24);
    source.set(100);
    b.clock.to(32);
    expect(smoothed.current).toBeGreaterThan(0);
    expect(smoothed.current).toBeLessThan(100);
    expect(smoothed.speed).toBeGreaterThan(0);
    expect(source.speed).toBeGreaterThan(0);

    source.set(500, { jump: true });
    expect(smoothed.current).toBe(500);
    expect(smoothed.speed).toBe(0);
    expect(source.speed).toBe(0);

    let captured: Start | undefined;
    el.run(
      captureSpring((s) => {
        captured = s;
      }),
      { to: { x: 600 } },
    );
    expect(captured?.pose.x).toBe(500);
    expect(captured?.speed.x).toBe(0);

    // A normal set still springs.
    const second = b.engine.value(0);
    const follower = b.engine.smooth(second);
    second.set(100);
    b.clock.to(48);
    expect(follower.current).toBeGreaterThan(0);
    expect(follower.current).toBeLessThan(100);
  });

  it("calls writer.cut once before write for marked elements only, on jump and cut()", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const engine = createEngine<Node>({
      clock,
      writer: {
        write: (node) => log.push(`write:${node.name}`),
        cut: (node) => log.push(`cut:${node.name}`),
        detach: () => {},
      },
    });
    const v = engine.value(0);
    const s = engine.smooth(v);
    const onValue = engine.element({ name: "val" }, REST);
    const onSmooth = engine.element({ name: "smooth" }, REST);
    const reader = engine.element({ name: "reader" }, REST);
    const other = engine.element({ name: "other" }, REST);

    onValue.run(trackX, null, { time: v });
    onSmooth.run(trackX, null, { time: s });
    reader.run((_t, _start, _p, world) => ({ x: world.poseOf(onValue, clock.now()).x ?? 0 }), null);
    clock.to(16);
    log.length = 0;

    v.set(200, { jump: true });
    other.cut();
    other.run(() => ({ x: 50 }), null);
    clock.to(32);

    expect(log.indexOf("cut:val")).toBeGreaterThanOrEqual(0);
    expect(log.indexOf("cut:val")).toBeLessThan(log.indexOf("write:val"));
    expect(log.indexOf("cut:smooth")).toBeGreaterThanOrEqual(0);
    expect(log.indexOf("cut:smooth")).toBeLessThan(log.indexOf("write:smooth"));
    expect(log.indexOf("cut:other")).toBeGreaterThanOrEqual(0);
    expect(log.indexOf("cut:other")).toBeLessThan(log.indexOf("write:other"));
    expect(log.includes("cut:reader")).toBe(false);

    // Cleared after the tick.
    log.length = 0;
    v.set(210);
    clock.to(48);
    expect(log.some((entry) => entry.startsWith("cut:"))).toBe(false);
  });
});
