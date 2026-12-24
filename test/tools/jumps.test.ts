import { describe, expect, it } from "vitest";
import { jumpsIn } from "../../src/tools/jumps.ts";
import { buildMotionJumpSteps } from "../../src/tools/motion-findings.ts";
import { type Frame, jumps } from "../../src/tools/page.ts";

const FRAME = 1000 / 60;

/** Frames of one element at `xs`, `times` apart (default one 60 fps frame each), with the scroll at `scrolls`. */
function framesOf(
  xs: readonly (number | undefined)[],
  options: { readonly times?: readonly number[]; readonly scrolls?: readonly number[] } = {},
): Frame[] {
  let t = 0;
  return xs.map((x, i) => {
    if (i > 0) t += options.times?.[i - 1] ?? FRAME;
    return {
      t,
      seen: x === undefined ? {} : { box: { x, y: 0, leaving: false } },
      scrollY: options.scrolls?.[i] ?? 0,
    };
  });
}

/** Positions after each step in `steps`, from 0. */
function walk(steps: readonly number[]): number[] {
  const xs = [0];
  for (const step of steps) xs.push((xs.at(-1) ?? 0) + step);
  return xs;
}

describe("E49: a jump is a step over the limit and over 3 times its neighbours' speed", () => {
  it("is no jump when an element moves fast but smoothly", () => {
    expect(jumps(framesOf(walk([0, 30, 60, 90, 90, 60, 30, 0])), 40)).toEqual([]);
  });

  it("is no jump when a pose answers a scroll that stops one frame late, faster than the scroll", () => {
    const scrolls = [0, 67, 133, 200, 200, 200];
    const xs = [0, 0, 100, 200, 300, 300];
    expect(jumps(framesOf(xs, { scrolls }), 40)).toEqual([]);
  });

  it("is no jump when one slow frame carries an element as far as its speed takes it", () => {
    const times = [FRAME, FRAME, 130, FRAME, FRAME];
    const steps = [45, 45, 45 * (130 / FRAME), 45, 45];
    expect(jumps(framesOf(walk(steps), { times }), 40)).toEqual([]);
  });

  it("is no jump when a pose paced by the scroll's frames crosses a slow frame", () => {
    const times = [FRAME, FRAME, 500, FRAME, FRAME];
    const scrolls = [0, 27, 53, 80, 80, 80];
    const xs = [0, 0, 40, 80, 121, 121];
    expect(jumps(framesOf(xs, { times, scrolls }), 40)).toEqual([]);
  });

  it("finds a snap from rest", () => {
    const found = jumps(framesOf(walk([0, 0, 200, 0, 0])), 40);
    expect(found.map((jump) => jump.px)).toEqual([200]);
  });

  it("finds a snap in the middle of fast motion", () => {
    const found = jumps(framesOf(walk([30, 30, 230, 30, 30])), 40);
    expect(found.map((jump) => jump.px)).toEqual([230]);
  });

  it("compares an element's first and last steps with their one neighbour", () => {
    const found = jumps(framesOf([undefined, 0, 200, 205, 210, 410, undefined]), 40);
    expect(found.map((jump) => jump.px)).toEqual([200, 200]);
  });

  it("allows the scroll between the two frames on top of the limit", () => {
    const scrolls = [0, 0, 300, 300];
    expect(jumps(framesOf([0, 0, 300, 300], { scrolls }), 40)).toEqual([]);
  });

  it("E50: runs the motion check's step builder through jumpsIn on a snap from rest and a smooth fast run", () => {
    const snapPoses = walk([0, 0, 200, 0, 0]).map((x) => ({ x }));
    const snapSteps = buildMotionJumpSteps(snapPoses, "position");
    expect(jumpsIn(snapSteps)).toEqual([2]);

    const smoothPoses = walk([0, 30, 60, 90, 90, 60, 30, 0]).map((x) => ({ x }));
    const smoothSteps = buildMotionJumpSteps(smoothPoses, "position");
    expect(jumpsIn(smoothSteps)).toEqual([]);
  });
});
