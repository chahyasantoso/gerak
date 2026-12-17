import { describe, expect, it } from "vitest";
import type { Move } from "../../src/core/index.ts";
import {
  along,
  easeTo,
  keyframes,
  loop,
  path,
  springTo,
  type Keyframe,
  type Path,
} from "../../src/moves/index.ts";
import { bench } from "../core/bench.ts";

const FRAMES = 20;

function frames(step: () => void): void {
  for (let f = 0; f < FRAMES; f += 1) step();
}

describe("a move works out what its params give once, not once a frame", () => {
  it("springTo reads its stiffness once per params object", () => {
    const { clock, engine } = bench();
    let reads = 0;
    const params = {
      to: { x: 100 },
      get stiffness(): number {
        reads += 1;
        return 170;
      },
    };
    engine.element({ name: "a" }, { x: 0 }).run(springTo, params);
    frames(() => clock.step(16));
    expect(reads).toBe(1);
  });

  it("smooth keyframes read their stops once per start", () => {
    const { clock, engine } = bench();
    let reads = 0;
    const stop = (at: number, x: number): Keyframe => ({
      at,
      get to() {
        reads += 1;
        return { x };
      },
    });
    const stops = [stop(100, 40), stop(200, 10), stop(400, 60)];
    engine.element({ name: "a" }, { x: 0 }).run(keyframes, { stops, smooth: true });
    clock.step(16);
    const first = reads;
    frames(() => clock.step(16));
    expect(reads).toBe(first);
  });

  it("along samples its path's start once per path", () => {
    const { clock, engine } = bench();
    const shape = path("M 0 0 C 50 -80 100 80 150 0");
    let starts = 0;
    const counted: Path = {
      length: shape.length,
      sample: (u) => {
        if (u === 0) starts += 1;
        return shape.sample(u);
      },
    };
    engine.element({ name: "a" }, { x: 0, y: 0 }).run(along, { path: counted, ms: 500 });
    frames(() => clock.step(16));
    expect(starts).toBeLessThanOrEqual(2);
  });
});

describe("loop finds where its move ended once per start", () => {
  it("a loop held past its move's end asks the move a few times a frame, not a search's worth", () => {
    const { clock, engine } = bench();
    let calls = 0;
    const counted: Move<{ readonly to: { x: number }; readonly ms: number }> = (
      t,
      start,
      params,
      world,
    ) => {
      calls += 1;
      return easeTo(t, start, params, world);
    };
    engine
      .element({ name: "a" }, { x: 0 })
      .run(loop(counted, { ms: 1000 }), { to: { x: 50 }, ms: 100 });
    clock.step(300);
    const before = calls;
    frames(() => clock.step(16));
    expect(calls - before).toBeLessThanOrEqual(FRAMES * 6);
  });
});
