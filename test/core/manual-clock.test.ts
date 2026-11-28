import { describe, expect, it } from "vitest";
import { createManualClock } from "../../src/core/index.ts";

describe("the manual clock", () => {
  it("runs a scheduled tick once, when the clock next moves, at the new time", () => {
    const clock = createManualClock(5);
    const seen: number[] = [];
    clock.schedule(() => seen.push(clock.now()));

    expect(clock.pending()).toBe(true);
    clock.step(10);
    clock.to(40);

    expect(seen).toEqual([15]);
    expect(clock.pending()).toBe(false);
  });

  it("runs a tick scheduled during a tick at the following move", () => {
    const clock = createManualClock();
    const seen: number[] = [];
    const tick = (): void => {
      seen.push(clock.now());
      clock.schedule(tick);
    };
    clock.schedule(tick);
    clock.to(10);
    clock.to(20);

    expect(seen).toEqual([10, 20]);
    expect(clock.pending()).toBe(true);
  });

  it("runs the same tick once however often it was scheduled", () => {
    const clock = createManualClock();
    let runs = 0;
    const tick = (): void => {
      runs += 1;
    };
    clock.schedule(tick);
    clock.schedule(tick);
    clock.step(1);

    expect(runs).toBe(1);
  });

  it("moves without a tick on set, leaving the tick for the next move", () => {
    const clock = createManualClock();
    const seen: number[] = [];
    clock.schedule(() => seen.push(clock.now()));
    clock.set(7);

    expect(seen).toEqual([]);
    expect(clock.pending()).toBe(true);
    clock.to(16);
    expect(seen).toEqual([16]);
  });

  it("never moves back", () => {
    const clock = createManualClock(10);

    expect(() => clock.to(9)).toThrow(RangeError);
    expect(clock.now()).toBe(10);
  });
});
