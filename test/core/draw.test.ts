import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Clock,
} from "../../src/core/index.ts";
import { slide } from "./fixtures.ts";

describe("E33: engine.draw() draws at now without clearing a scheduled tick", () => {
  it("writes what the next tick would, flushes, and emits no call", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const calls: string[] = [];
    engine.onCall((call) => calls.push(call.kind));

    const el = engine.element("a", { x: 0 });
    el.run(slide, { to: { x: 100 }, ms: 100 });
    calls.length = 0;

    clock.set(50);
    engine.draw();

    expect(writer.poseAt("a", 50)?.x).toBeCloseTo(50, 6);
    expect(writer.flushes).toEqual([50]);
    expect(calls).toEqual([]);
  });

  it("leaves exactly one tick waiting when a tick is already scheduled", () => {
    const manual = createManualClock(0);
    let scheduledCount = 0;
    const clock: Clock = {
      now: () => manual.now(),
      schedule: (tick) => {
        scheduledCount += 1;
        manual.schedule(tick);
      },
    };
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const el = engine.element("a", { x: 0 });
    el.run(slide, { to: { x: 100 }, ms: 100 });

    expect(scheduledCount).toBe(1);
    expect(manual.pending()).toBe(true);

    manual.set(25);
    engine.draw();

    expect(scheduledCount).toBe(1);
    expect(manual.pending()).toBe(true);
    expect(writer.poseAt("a", 25)?.x).toBeCloseTo(15.625, 6);
  });

  it("keeps the loop running when called mid-motion and leaves it idle when nothing moves", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const el = engine.element("a", { x: 0 });
    clock.step(16);
    expect(clock.pending()).toBe(false);

    engine.draw();
    expect(clock.pending()).toBe(false);

    el.run(slide, { to: { x: 100 }, ms: 100 });
    clock.step(50);
    clock.set(70);
    engine.draw();
    const mid = writer.poseAt("a", 70)?.x ?? 0;
    expect(mid).toBeGreaterThan(writer.poseAt("a", 66)?.x ?? 0);
    expect(mid).toBeLessThan(100);
    expect(clock.pending()).toBe(true);
    clock.to(120);
    expect(writer.poseAt("a", 120)?.x).toBe(100);
    clock.step(16);
    expect(clock.pending()).toBe(false);
  });

  it("recovers from a throwing move the same way a tick does", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const a = engine.element("a", { x: 0 });
    const b = engine.element("b", { x: 0 });
    a.run((t) => {
      if (t > 10) throw new Error("boom");
      return { x: t };
    }, {});
    b.run(slide, { to: { x: 100 }, ms: 100 });

    clock.set(50);
    expect(() => engine.draw()).toThrow("boom");
    expect(writer.poseAt("b", 50)?.x).toBeCloseTo(50, 6);
    expect(writer.flushes).toEqual([50]);

    clock.set(60);
    expect(() => engine.draw()).not.toThrow();
    expect(writer.poseAt("b", 60)?.x).toBeCloseTo(64.8, 6);
  });
});
