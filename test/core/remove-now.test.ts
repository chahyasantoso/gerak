import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type ManualClock,
} from "../../src/core/index.ts";
import { easeTo, oscillate, throwOut } from "../../src/moves/index.ts";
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

describe("E95: remove({ now: true }) cuts a removal short", () => {
  it("detaches at the next frame while an exit plays, where a plain second remove waits for the exit", () => {
    const { clock, writer, engine } = bench();
    const el = engine.element("card", { x: 0, y: 0, opacity: 1 });
    el.remove(easeTo, { to: { opacity: 0 }, ms: 600 });
    frames(clock, 160);
    el.remove();
    frames(clock, 320);
    expect(writer.detached).toEqual([]);

    el.remove({ now: true });
    const writesBefore = writer.writes.length;
    clock.step(16);
    expect(writer.detached).toEqual([{ node: "card", time: 336, keep: false }]);
    expect(writer.writes).toHaveLength(writesBefore);
  });

  it("detaches at the next frame when a removal waits on its at", () => {
    const { clock, writer, engine } = bench();
    const el = engine.element("card", { x: 0 });
    el.remove(throwOut, { vx: 100, vy: -200, ms: 300 }, { at: 1000 });
    frames(clock, 48);
    el.remove({ now: true });
    clock.step(16);
    expect(writer.detached).toEqual([{ node: "card", time: 64, keep: false }]);
  });

  it("removes an element nothing is removing, as remove() does", () => {
    const { clock, writer, engine } = bench();
    const el = engine.element("card", { x: 0 });
    el.run(oscillate, { by: { x: 10 }, ms: 400 });
    frames(clock, 48);
    el.remove({ now: true });
    clock.step(16);
    expect(writer.detached).toEqual([{ node: "card", time: 64, keep: false }]);
  });

  it("refuses an exit or an at beside now, and changes nothing", () => {
    const { clock, writer, engine } = bench();
    const el = engine.element("card", { x: 0, opacity: 1 });
    expect(() =>
      // @ts-expect-error an exit with now is refused by the types too
      el.remove(easeTo, { to: { opacity: 0 }, ms: 100 }, { now: true }),
    ).toThrow(RangeError);
    expect(() => el.remove({ now: true, at: 50 })).toThrow(RangeError);
    frames(clock, 200);
    expect(writer.detached).toEqual([]);
  });

  it("replays a removal cut short identically", () => {
    const { clock, writer, engine } = bench();
    const rec = record(engine);
    const el = engine.element("card", { x: 0, opacity: 1 });
    el.run(easeTo, { to: { x: 80 }, ms: 300 });
    el.remove(easeTo, { to: { opacity: 0 }, ms: 400 }, { at: 100 });
    const times = frames(clock, 200);
    el.remove({ now: true });
    times.push(...frames(clock, 400));
    rec.stop();

    const replayedClock = createManualClock(0);
    const replayedWriter = createCollectingWriter<string>(replayedClock);
    replay(rec.calls, { clock: replayedClock, writer: replayedWriter, times });
    expect(replayedWriter.writes).toEqual(writer.writes);
    expect(replayedWriter.detached).toEqual(writer.detached);
    expect(writer.detached).toHaveLength(1);
  });
});
