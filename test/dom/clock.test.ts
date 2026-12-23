import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCollectingWriter, createEngine, type Move } from "../../src/core/index.ts";
import { VIRTUAL_TIME_FLAG } from "../../src/core/reader.ts";
import { createFrameClock } from "../../src/dom/index.ts";

const FRAME = 1000 / 144;

/** A stand-in browser: real time, and frames whose callbacks may run later than the frame's own time. */
let real = 0;
let queue: ((time: number) => void)[] = [];

const frame = (time: number, late = 0): void => {
  real = Math.max(real, time + late);
  const ready = queue;
  queue = [];
  for (const callback of ready) callback(time);
};

beforeEach(() => {
  real = 0;
  queue = [];
  vi.spyOn(performance, "now").mockImplementation(() => real);
  vi.stubGlobal("requestAnimationFrame", (callback: (time: number) => void) =>
    queue.push(callback),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, VIRTUAL_TIME_FLAG);
});

const drift: Move<null> = (t) => ({ x: t });

describe("E105: the frame clock steps by the frames' own times", () => {
  it("moves evenly when the frame callbacks run late by uneven amounts", () => {
    const clock = createFrameClock();
    const writer = createCollectingWriter<object>(clock);
    const engine = createEngine({ clock, writer });
    engine.element({}, { x: 0 }).run(drift, null);
    for (let i = 1; i <= 60; i += 1) frame(i * FRAME, (i * 7) % 6);

    const xs = writer.writes.map((write) => write.pose["x"] ?? NaN).slice(1);
    const steps = xs.slice(1).map((x, i) => x - (xs[i] ?? NaN));
    expect(steps.length).toBeGreaterThan(50);
    for (const step of steps) expect(step).toBeCloseTo(FRAME, 9);
  });

  it("holds the last frame's time between two frames, so a call there does not move the next", () => {
    const clock = createFrameClock();
    clock.schedule(() => clock.schedule(() => undefined));
    frame(100, 3);
    real = 107;
    expect(clock.now()).toBe(100);
    const seen: number[] = [];
    clock.schedule(() => seen.push(clock.now()));
    frame(108, 4);
    expect(seen).toEqual([108]);
  });

  it("reads one time all through a frame's tick", () => {
    const clock = createFrameClock();
    const seen: number[] = [];
    clock.schedule(() => {
      seen.push(clock.now());
      real += 5;
      seen.push(clock.now());
    });
    frame(50, 2);
    expect(seen).toEqual([50, 50]);
  });

  it("runs on by itself with no frame waiting, and 100 ms after a frame that no other follows", () => {
    const clock = createFrameClock();
    clock.schedule(() => undefined);
    frame(10);
    real = 40;
    expect(clock.now()).toBe(40);

    clock.schedule(() => clock.schedule(() => undefined));
    frame(50);
    real = 149;
    expect(clock.now()).toBe(50);
    real = 400;
    expect(clock.now()).toBe(400);
  });

  it("never goes back, when a frame's own time is before a call already made", () => {
    const clock = createFrameClock();
    real = 105;
    expect(clock.now()).toBe(105);
    const seen: number[] = [];
    clock.schedule(() => seen.push(clock.now()));
    frame(100, 6);
    expect(seen).toEqual([105]);
    expect(clock.now()).toBe(106);
  });

  it("reads a tool's virtual time exactly between two frames", () => {
    Reflect.set(globalThis, VIRTUAL_TIME_FLAG, true);
    const clock = createFrameClock();
    clock.schedule(() => clock.schedule(() => undefined));
    frame(100);
    real = 104;
    expect(clock.now()).toBe(104);
  });
});
