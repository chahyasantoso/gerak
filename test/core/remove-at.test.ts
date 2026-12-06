import { describe, expect, it, vi } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Move,
} from "../../src/core/index.ts";
import { createStarts } from "../../src/core/starts.ts";
import { easeTo, throwOut } from "../../src/moves/index.ts";
import { record, replay } from "../../src/tools/index.ts";

const stepFrames = (clock: ReturnType<typeof createManualClock>, until: number, dt = 16): void => {
  while (clock.now() < until) clock.step(dt);
};

describe("E85: remove at a time", () => {
  it("without exit gives the same writes and detach time as remove called at T, with nothing detached before T", () => {
    const clockA = createManualClock(0);
    const writerA = createCollectingWriter<string>(clockA);
    const engineA = createEngine({ clock: clockA, writer: writerA });
    const elA = engineA.element("card", { x: 0 });
    elA.run(easeTo, { to: { x: 100 }, ms: 400 });
    elA.remove({ at: 200 });

    const clockB = createManualClock(0);
    const writerB = createCollectingWriter<string>(clockB);
    const engineB = createEngine({ clock: clockB, writer: writerB });
    const elB = engineB.element("card", { x: 0 });
    elB.run(easeTo, { to: { x: 100 }, ms: 400 });

    for (let t = 16; t <= 400; t += 16) {
      clockA.to(t);
      if (t >= 200 && t - 16 < 200) {
        clockB.set(200);
        elB.remove();
      }
      clockB.to(t);
      if (t < 200) expect(writerA.detached).toEqual([]);
    }

    expect(writerA.writes).toEqual(writerB.writes);
    expect(writerA.detached).toEqual(writerB.detached);
    expect(writerA.detached).toHaveLength(1);
    expect(writerA.detached[0]?.time).toBeGreaterThanOrEqual(200);
  });

  it("with throwOut exit gives the same poses frame by frame and same detach time as remove called at T", () => {
    const exitParams = { vx: 120, vy: -300, ms: 300 };

    const clockA = createManualClock(0);
    const writerA = createCollectingWriter<string>(clockA);
    const engineA = createEngine({ clock: clockA, writer: writerA });
    const elA = engineA.element("card", { x: 0, y: 0, opacity: 1 });
    elA.run(easeTo, { to: { x: 100 }, ms: 400 });
    elA.remove(throwOut, exitParams, { at: 200 });

    const clockB = createManualClock(0);
    const writerB = createCollectingWriter<string>(clockB);
    const engineB = createEngine({ clock: clockB, writer: writerB });
    const elB = engineB.element("card", { x: 0, y: 0, opacity: 1 });
    elB.run(easeTo, { to: { x: 100 }, ms: 400 });

    for (let t = 16; t <= 700; t += 16) {
      clockA.to(t);
      if (t >= 200 && t - 16 < 200) {
        clockB.set(200);
        elB.remove(throwOut, exitParams);
      }
      clockB.to(t);
    }

    expect(writerA.writes).toEqual(writerB.writes);
    expect(writerA.detached).toEqual(writerB.detached);
    expect(writerA.detached).toHaveLength(1);
    expect(writerA.detached[0]?.time).toBeGreaterThanOrEqual(500);
  });

  it("allows a run started between remove({ at }) and T to run and be written", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const el = engine.element("card", { x: 0 });
    el.remove({ at: 200 });

    clock.to(50);
    el.run(easeTo, { to: { x: 100 }, ms: 100 });
    clock.to(100);

    expect(writer.detached).toEqual([]);
    expect(writer.poseAt("card", 100)?.x).toBeGreaterThan(0);

    clock.to(200);
    expect(writer.detached).toHaveLength(1);
  });

  it("ignores a second remove while one is already waiting", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const el = engine.element("card", { x: 0 });
    el.remove({ at: 200 });
    el.remove({ at: 50 });

    clock.to(100);
    expect(writer.detached).toEqual([]);

    clock.to(200);
    expect(writer.detached).toHaveLength(1);
  });

  it("treats at in the past as now", () => {
    const clock = createManualClock(100);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const el = engine.element("card", { x: 0 });
    el.remove({ at: 20 });

    clock.step(16);
    expect(writer.detached).toEqual([{ node: "card", time: 116, keep: false }]);
  });

  it("never calls a move scheduled after removal and forget() removes entries while keeping heap order", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const el = engine.element("card", { x: 0 });
    const move = vi.fn<Move<Record<string, never>>>((t) => (t > 100 ? null : { x: t }));
    el.run(move, {}, { at: 2000 });
    el.remove({ at: 1000 });

    stepFrames(clock, 2500, 100);
    expect(writer.detached).toHaveLength(1);
    expect(move).not.toHaveBeenCalled();

    // Unit test of Starts.forget: drops all entries for one item, keeps heap order for the rest.
    const starts = createStarts<string>();
    starts.push(30, "a");
    starts.push(10, "b");
    starts.push(20, "a");
    starts.push(40, "c");
    starts.push(15, "d");
    starts.forget("a");

    const order: Array<{ at: number; item: string }> = [];
    for (let next = starts.first(); next !== undefined; next = starts.first()) {
      order.push(next);
      starts.shift();
    }
    expect(order).toEqual([
      { at: 10, item: "b" },
      { at: 15, item: "d" },
      { at: 40, item: "c" },
    ]);

    starts.push(5, "only");
    starts.forget("only");
    expect(starts.first()).toBeUndefined();
  });

  it("replays recorded timed removals identically", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const rec = record(engine);

    const el = engine.element("card", { x: 0, opacity: 1 });
    el.run(easeTo, { to: { x: 80 }, ms: 300 });
    el.remove(easeTo, { to: { opacity: 0 }, ms: 100 }, { at: 150 });

    const times: number[] = [];
    for (let t = 16; t <= 400; t += 16) {
      times.push(t);
      clock.to(t);
    }
    rec.stop();

    const replayedClock = createManualClock(0);
    const replayedWriter = createCollectingWriter<string>(replayedClock);
    replay(rec.calls, { clock: replayedClock, writer: replayedWriter, times });

    expect(replayedWriter.writes).toEqual(writer.writes);
    expect(replayedWriter.detached).toEqual(writer.detached);
  });
});
