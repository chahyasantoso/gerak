import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type ManualClock,
} from "../../src/core/index.ts";
import { easeTo, oscillate } from "../../src/moves/index.ts";
import { record, replay } from "../../src/tools/index.ts";

const frames = (clock: ManualClock, until: number, dt = 16): number[] => {
  const times: number[] = [];
  while (clock.now() < until) {
    clock.step(dt);
    times.push(clock.now());
  }
  return times;
};

const bench = () => {
  const clock = createManualClock(0);
  const writer = createCollectingWriter<string>(clock);
  const engine = createEngine({ clock, writer });
  return { clock, writer, engine };
};

describe("E96: element.stop({ lane }) stops every run on a lane", () => {
  it("writes what stopping each run's handle writes, with no handle kept", () => {
    const a = bench();
    const b = bench();
    const elA = a.engine.element("card", { x: 0, y: 0 });
    const elB = b.engine.element("card", { x: 0, y: 0 });
    elA.lane("drift", { mode: "add" });
    elB.lane("drift", { mode: "add" });
    elA.run(oscillate, { by: { x: 20 }, ms: 500 }, { lane: "drift" });
    elA.run(oscillate, { by: { y: 10 }, ms: 300 }, { lane: "drift" });
    const runX = elB.run(oscillate, { by: { x: 20 }, ms: 500 }, { lane: "drift" });
    const runY = elB.run(oscillate, { by: { y: 10 }, ms: 300 }, { lane: "drift" });

    frames(a.clock, 208);
    frames(b.clock, 208);
    elA.stop({ lane: "drift" });
    runX.stop();
    runY.stop();
    frames(a.clock, 600);
    frames(b.clock, 600);

    expect(a.writer.writes).toEqual(b.writer.writes);
    const held = a.writer.poseAt("card", 208);
    expect(held?.x).not.toBe(0);
    expect(a.writer.poseAt("card", 600)).toEqual(held);
  });

  it("leaves other lanes running and drops a run that waits on its at", () => {
    const { clock, writer, engine } = bench();
    const el = engine.element("card", { x: 0, y: 0 });
    el.lane("drift", { mode: "add" });
    el.run(easeTo, { to: { y: 100 }, ms: 400 });
    el.run(oscillate, { by: { x: 20 }, ms: 500 }, { lane: "drift" });
    el.run(easeTo, { to: { x: 50 }, ms: 100 }, { lane: "drift", at: 300 });
    frames(clock, 112);
    el.stop({ lane: "drift" });
    frames(clock, 500);

    const held = writer.poseAt("card", 112)?.x;
    expect(writer.poseAt("card", 500)?.x).toBe(held);
    expect(writer.poseAt("card", 500)?.y).toBe(100);
    expect(el.runs().filter((run) => run.lane === "drift" && run.state === "waiting")).toEqual([]);
  });

  it("stops the main lane when no lane is named", () => {
    const { clock, writer, engine } = bench();
    const el = engine.element("card", { x: 0 });
    el.run(easeTo, { to: { x: 100 }, ms: 400 });
    frames(clock, 192);
    el.stop();
    frames(clock, 500);
    const held = writer.poseAt("card", 192)?.x;
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThan(100);
    expect(writer.poseAt("card", 500)?.x).toBe(held);
  });

  it("does nothing for a lane the element does not have", () => {
    const { clock, writer, engine } = bench();
    const el = engine.element("card", { x: 0 });
    el.run(easeTo, { to: { x: 100 }, ms: 400 });
    frames(clock, 96);
    el.stop({ lane: "nowhere" });
    frames(clock, 500);
    expect(writer.poseAt("card", 500)?.x).toBe(100);
  });

  it("replays a stopped lane identically", () => {
    const { clock, writer, engine } = bench();
    const rec = record(engine);
    const el = engine.element("card", { x: 0 });
    el.lane("drift", { mode: "add" });
    el.run(oscillate, { by: { x: 20 }, ms: 500 }, { lane: "drift" });
    const times = frames(clock, 160);
    el.stop({ lane: "drift" });
    times.push(...frames(clock, 400));
    rec.stop();

    const replayedClock = createManualClock(0);
    const replayedWriter = createCollectingWriter<string>(replayedClock);
    replay(rec.calls, { clock: replayedClock, writer: replayedWriter, times });
    expect(replayedWriter.writes).toEqual(writer.writes);
  });
});
