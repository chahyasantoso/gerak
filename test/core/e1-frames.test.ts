import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { bench, drive, frames, read, travel, type Node } from "./bench.ts";
import { glide, hold, shake, slide, toss } from "./fixtures.ts";

const REST: Pose = { x: 0, y: 0, opacity: 1 };
const UNTIL = 1800;
const SAMPLES = Array.from({ length: UNTIL / 25 + 1 }, (_, i) => i * 25);

function seededGaps(seed: number, until: number): number[] {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const times: number[] = [];
  for (let time = 0; time <= until; time += 1 + Math.floor(next() * 40)) times.push(time);
  return times;
}

/** Plays one fixed script on a fresh engine through the given frame times; returns poses at SAMPLES. */
function session(frameTimes: readonly number[]): Pose[] {
  const b = bench();
  const node: Node = { name: "card" };
  const el = b.engine.element(node, REST);
  el.lane("wobble", { mode: "add" });
  el.lane("hover", { mode: "replace", order: 5 });
  const travelRun = el.run(glide, { to: { x: 100 } });
  const script = new Map<number, () => void>([
    [120, () => travelRun.change({ to: { x: 40 } })],
    [300, () => el.run(shake, { amp: 10, period: 300 }, { lane: "wobble" })],
    [400, () => el.run(slide, { to: { y: 50 }, ms: 300 }, { at: 520 })],
    [700, () => el.run(hold, { pose: { x: 60, opacity: 0.5 } }, { lane: "hover" })],
    [1000, () => el.release("hover", { ms: 150 })],
    [1300, () => el.run(toss, { vx: 50, vy: -100, g: 400, ms: 300 })],
  ]);
  drive(b.clock, [...frameTimes, ...SAMPLES], script);
  return SAMPLES.map((time) => ({
    x: read(b, node, "x", time, REST),
    y: read(b, node, "y", time, REST),
    opacity: read(b, node, "opacity", time, REST),
  }));
}

describe("E1: an element's pose depends only on the calls and their times", () => {
  it("gives equal poses at the same times at 60 Hz, at 144 Hz and at random gaps", () => {
    const at60 = session(frames(60, UNTIL));
    const at144 = session(frames(144, UNTIL));
    const random = session(seededGaps(7, UNTIL));

    expect(travel(at60.map((pose) => pose.x ?? 0))).toBeGreaterThan(30);
    expect(travel(at60.map((pose) => pose.y ?? 0))).toBeGreaterThan(30);
    expect(travel(at60.map((pose) => pose.opacity ?? 1))).toBeGreaterThan(0.2);

    expect(at144).toEqual(at60);
    expect(random).toEqual(at60);
  });
});
