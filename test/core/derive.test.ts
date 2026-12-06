import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  createTimeline,
  type Engine,
  type Pose,
} from "../../src/core/index.ts";
import { easeTo, follow, scrub } from "../../src/moves/index.ts";
import { record, replay } from "../../src/tools/index.ts";

describe("E81: engine.derive", () => {
  it("computes its pose from its inputs' poses in the same tick across clock and value runs", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const a = engine.element("a", { x: 10, y: 0 });
    const b = engine.element("b", { x: 20, y: 5 });
    const v = engine.value(0);
    a.run(easeTo, { to: { x: 110 }, ms: 200 });
    b.run(scrub(easeTo, { ms: 100 }), { to: { y: 55 }, ms: 100 }, { time: v });
    const mid = engine.derive("mid", [a, b], (pa, pb) => ({
      x: ((pa.x ?? 0) + (pb.x ?? 0)) / 2,
      y: (pa.y ?? 0) + (pb.y ?? 0),
    }));

    expect(mid.node).toBe("mid");
    v.set(50);
    clock.to(100);

    const pa = writer.poseAt("a", 100);
    const pb = writer.poseAt("b", 100);
    const pm = writer.poseAt("mid", 100);
    expect(pa).toBeDefined();
    expect(pb).toBeDefined();
    expect(pm).toEqual({
      x: ((pa?.x ?? 0) + (pb?.x ?? 0)) / 2,
      y: (pa?.y ?? 0) + (pb?.y ?? 0),
    });

    v.set(100);
    clock.to(200);
    expect(writer.poseAt("mid", 200)).toEqual({ x: 65, y: 55 });
  });

  it("relearns when an input gets a new run mid-flight", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const a = engine.element("a", { x: 0 });
    engine.derive("d", [a], (pa) => ({ x: (pa.x ?? 0) * 2 }));
    a.run(easeTo, { to: { x: 100 }, ms: 200 });

    clock.to(100);
    a.run(easeTo, { to: { x: 300 }, ms: 200 });
    clock.to(300);

    expect(writer.poseAt("a", 300)).toEqual({ x: 300 });
    expect(writer.poseAt("d", 300)).toEqual({ x: 600 });
  });

  it("sets its rest pose to fn of its inputs' rest poses", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const a = engine.element("a", { x: 12, y: 4 });
    const b = engine.element("b", { x: 8, y: 6 });
    engine.derive("sum", [a, b], (pa, pb) => ({
      x: (pa.x ?? 0) + (pb.x ?? 0),
      y: (pa.y ?? 0) + (pb.y ?? 0),
    }));

    expect(writer.poseAt("sum", 0)).toEqual({ x: 20, y: 10 });
  });

  it("throws a RangeError for empty inputs or an input from another engine", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const other = createEngine({ clock, writer: createCollectingWriter<string>(clock) });
    const foreign = other.element("foreign", { x: 0 });

    expect(() => engine.derive("empty", [], () => ({ x: 0 }))).toThrow(RangeError);
    expect(() => engine.derive("empty", [], () => ({ x: 0 }))).toThrow(/^gerak: derive/);
    expect(() => engine.derive("bad", [foreign], (p) => ({ x: p.x ?? 0 }))).toThrow(RangeError);
    expect(() => engine.derive("bad", [foreign], (p) => ({ x: p.x ?? 0 }))).toThrow(
      /^gerak: derive/,
    );
  });

  it("throws the loop error when an input follows the derived element", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const a = engine.element("a", { x: 0, y: 0 });
    const d = engine.derive("d", [a], (pa) => ({ x: (pa.x ?? 0) + 10, y: pa.y ?? 0 }));

    expect(() => {
      a.run(follow, { target: d, ms: 100 });
      clock.to(16);
    }).toThrow(/follows itself through a loop/);
  });

  it("gives the same derived poses across timeline seek forward, back, and forward as straight play", () => {
    const build = (engine: Engine<string>): void => {
      const a = engine.element("a", { x: 0 });
      const b = engine.element("b", { y: 10 });
      a.run(easeTo, { to: { x: 200 }, ms: 400 });
      b.run(easeTo, { to: { y: 90 }, ms: 400 });
      engine.derive("d", [a, b], (pa, pb) => ({
        x: (pa.x ?? 0) * 0.5,
        y: (pb.y ?? 0) + 5,
      }));
    };

    const playClock = createManualClock(0);
    const playWriter = createCollectingWriter<string>(playClock);
    const playTl = createTimeline({ clock: playClock, writer: playWriter, ms: 500, build });
    playTl.play();
    for (let t = 16; t <= 240; t += 16) playClock.to(t);
    const straightPose = playWriter.poseAt("d", Number.POSITIVE_INFINITY);

    const seekClock = createManualClock(0);
    const seekWriter = createCollectingWriter<string>(seekClock);
    const seekTl = createTimeline({ clock: seekClock, writer: seekWriter, ms: 500, build });
    seekTl.seek(350);
    seekTl.seek(100);
    seekTl.seek(240);
    const soughtPose = seekWriter.poseAt("d", Number.POSITIVE_INFINITY);

    expect(straightPose).toBeDefined();
    expect(soughtPose).toEqual(straightPose);
  });

  it("gives the same derived poses under record and replay", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const rec = record(engine);
    const a = engine.element("a", { x: 0 });
    const b = engine.element("b", { y: 0 });
    engine.derive("d", [a, b], (pa, pb) => ({
      x: (pa.x ?? 0) + 10,
      y: (pb.y ?? 0) * 2,
    }));
    a.run(easeTo, { to: { x: 100 }, ms: 200 });
    b.run(easeTo, { to: { y: 50 }, ms: 200 });
    const times = [0, 50, 100, 150, 200];
    for (const t of times) clock.to(t);
    rec.stop();

    const replayClock = createManualClock(0);
    const replayWriter = createCollectingWriter<string>(replayClock);
    replay(rec.calls, { clock: replayClock, writer: replayWriter, times });

    for (const t of times) {
      expect(replayWriter.poseAt("d", t)).toEqual(writer.poseAt("d", t));
    }
  });

  it("lets a replace lane above main take only the keys it writes", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const a = engine.element("a", { x: 0, y: 0 });
    a.run(easeTo, { to: { x: 100, y: 50 }, ms: 200 });
    const d = engine.derive(
      "d",
      [a],
      (pa): Pose => ({
        x: (pa.x ?? 0) + 10,
        y: (pa.y ?? 0) + 20,
      }),
    );
    d.lane("override", { mode: "replace", order: 2 });
    d.run(easeTo, { to: { y: 999 }, ms: 200 }, { lane: "override" });

    clock.to(200);
    expect(writer.poseAt("d", 200)).toEqual({ x: 110, y: 999 });
  });

  it("cuts every element derived from a cut element, transitively, in the same frame", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const a = engine.element("a", { x: 0 });
    const other = engine.element("other", { x: 0 });
    engine.derive("d", [a, other], (pa, po) => ({ x: (pa.x ?? 0) + (po.x ?? 0) }));
    const d = engine.derive("dd", [other], (po) => ({ x: po.x ?? 0 }));
    engine.derive("ddd", [d], (pd) => ({ x: pd.x ?? 0 }));
    clock.to(16);
    other.cut();
    clock.to(32);
    expect(writer.cuts.map((cut) => cut.node).sort()).toEqual(["d", "dd", "ddd", "other"]);
    a.cut();
    clock.to(48);
    expect(
      writer.cuts
        .slice(4)
        .map((cut) => cut.node)
        .sort(),
    ).toEqual(["a", "d"]);
  });

  it("cuts an element derived from one a jumping value cuts", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const v = engine.value(0);
    const a = engine.element("a", { x: 0 });
    a.run(scrub(easeTo, { ms: 100 }), { to: { x: 100 }, ms: 100 }, { time: v });
    engine.derive("d", [a], (pa) => ({ x: pa.x ?? 0 }));
    clock.to(16);
    v.set(100, { jump: true });
    clock.to(32);
    expect(writer.cuts.map((cut) => cut.node).sort()).toEqual(["a", "d"]);
  });
});
