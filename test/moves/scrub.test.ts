import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Pose,
} from "../../src/core/index.ts";
import { ease } from "../../src/moves/math/ease.ts";
import { scrub } from "../../src/moves/scrub.ts";
import { arc, easeTo } from "../../src/moves/timed.ts";

type Node = { readonly name: string };

function setup(rest: Pose) {
  const clock = createManualClock(0);
  const writer = createCollectingWriter<Node>(clock);
  const engine = createEngine({ clock, writer });
  const node: Node = { name: "box" };
  const el = engine.element(node, rest);
  const value = engine.value(0);
  return {
    clock,
    writer,
    el,
    value,
    latest: () => {
      const hits = writer.writes.filter((w) => w.node === node);
      return hits[hits.length - 1]?.pose;
    },
  };
}

describe("scrub", () => {
  it("scrub(easeTo) plays forward, past ms, back to 0, and to halfway without ending", () => {
    const { clock, el, value, latest } = setup({ x: 0 });
    el.run(
      scrub(easeTo, { ms: 100 }),
      { to: { x: 100 }, ms: 100, ease: ease.linear },
      {
        time: value,
      },
    );

    clock.to(10);
    expect(latest()?.x).toBe(0);

    value.set(150);
    clock.to(20);
    expect(latest()?.x).toBe(100);

    value.set(0);
    clock.to(30);
    expect(latest()?.x).toBe(0);

    value.set(50);
    clock.to(40);
    expect(latest()?.x).toBe(50);
  });

  it("scrub(arc) plays forward, past ms, back to 0, and to halfway without ending", () => {
    const { clock, el, value, latest } = setup({ x: 0, y: 0 });
    el.run(
      scrub(arc, { ms: 100 }),
      { to: { x: 100, y: 0 }, ms: 100, height: 40 },
      {
        time: value,
      },
    );

    clock.to(10);
    expect(latest()).toEqual({ x: 0, y: 0 });

    value.set(150);
    clock.to(20);
    expect(latest()).toEqual({ x: 100, y: 0 });

    value.set(0);
    clock.to(30);
    expect(latest()).toEqual({ x: 0, y: 0 });

    value.set(50);
    clock.to(40);
    expect(latest()?.x).toBeCloseTo(50, 9);
    expect(latest()?.y).toBeCloseTo(-40, 9);
  });

  it("without scrub, plain easeTo ends past ms and ignores later value sets", () => {
    const { clock, el, value, latest } = setup({ x: 0 });
    el.run(easeTo, { to: { x: 100 }, ms: 100, ease: ease.linear }, { time: value });

    clock.to(10);
    expect(latest()?.x).toBe(0);

    value.set(150);
    clock.to(20);
    expect(latest()?.x).toBe(0);

    value.set(0);
    clock.to(30);
    expect(latest()?.x).toBe(0);

    value.set(50);
    clock.to(40);
    expect(latest()?.x).toBe(0);
  });

  it("throws RangeError when the inner move returns null inside [0, ms]", () => {
    const { el, value } = setup({ x: 0 });
    el.run(scrub(easeTo, { ms: 200 }), { to: { x: 100 }, ms: 100 }, { time: value });
    expect(() => value.set(150)).toThrow(RangeError);
  });

  it("refuses ms that is not above 0", () => {
    expect(() => scrub(easeTo, { ms: 0 })).toThrow(RangeError);
    expect(() => scrub(easeTo, { ms: -5 })).toThrow(RangeError);
    expect(() => scrub(easeTo, { ms: Number.NaN })).toThrow(RangeError);
  });
});
