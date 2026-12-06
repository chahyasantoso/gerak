import { describe, expect, it } from "vitest";
import { bench } from "./bench.ts";

describe("E77: engine.cross", () => {
  it("fires once per pass with the direction, never at creation, and treats equality as passed", () => {
    const b = bench();
    const v = b.engine.value(0);
    const seen: ("forward" | "back")[] = [];
    b.engine.cross(v, 0.5, (direction) => seen.push(direction));
    expect(seen).toEqual([]);

    v.set(0.4);
    expect(seen).toEqual([]);
    v.set(0.5);
    expect(seen).toEqual(["forward"]);
    v.set(0.8);
    expect(seen).toEqual(["forward"]);
    v.set(0.5);
    expect(seen).toEqual(["forward"]);
    v.set(0.49);
    expect(seen).toEqual(["forward", "back"]);
    v.set(0.1);
    expect(seen).toEqual(["forward", "back"]);
    v.set(0.9);
    expect(seen).toEqual(["forward", "back", "forward"]);
  });

  it("fires several points passed in one set ascending going up and descending going down", () => {
    const b = bench();
    const v = b.engine.value(0);
    const seen: string[] = [];
    b.engine.cross(v, 0.6, (dir) => seen.push(`0.6:${dir}`));
    b.engine.cross(v, 0.2, (dir) => seen.push(`0.2:${dir}`));
    b.engine.cross(v, 0.4, (dir) => seen.push(`0.4:${dir}`));

    v.set(1);
    expect(seen).toEqual(["0.2:forward", "0.4:forward", "0.6:forward"]);

    seen.length = 0;
    v.set(0);
    expect(seen).toEqual(["0.6:back", "0.4:back", "0.2:back"]);
  });

  it("fires ties at the same point in the order they were added", () => {
    const b = bench();
    const v = b.engine.value(0);
    const seen: string[] = [];
    b.engine.cross(v, 0.5, (dir) => seen.push(`first:${dir}`));
    b.engine.cross(v, 0.5, (dir) => seen.push(`second:${dir}`));
    b.engine.cross(v, 0.5, (dir) => seen.push(`third:${dir}`));

    v.set(1);
    expect(seen).toEqual(["first:forward", "second:forward", "third:forward"]);

    seen.length = 0;
    v.set(0);
    expect(seen).toEqual(["first:back", "second:back", "third:back"]);
  });

  it("does not stop later listeners when one throws, removes the throwing one, and reports the first error", () => {
    const b = bench();
    const v = b.engine.value(0);
    const boom1 = new Error("boom-1");
    const boom2 = new Error("boom-2");
    const seen: string[] = [];
    b.engine.cross(v, 0.2, () => {
      seen.push("0.2");
      throw boom1;
    });
    b.engine.cross(v, 0.4, () => {
      seen.push("0.4");
      throw boom2;
    });
    b.engine.cross(v, 0.6, (dir) => seen.push(`0.6:${dir}`));

    expect(() => v.set(1)).toThrow(boom1);
    expect(seen).toEqual(["0.2", "0.4", "0.6:forward"]);

    seen.length = 0;
    v.set(0);
    expect(seen).toEqual(["0.6:back"]);
  });

  it("ignores listeners added during a pass and skips listeners removed before their turn", () => {
    const b = bench();
    const v = b.engine.value(0);
    const seen: string[] = [];
    let offLater: (() => void) | undefined;
    b.engine.cross(v, 0.2, (dir) => {
      seen.push(`0.2:${dir}`);
      offLater?.();
      b.engine.cross(v, 0.4, (addedDir) => seen.push(`added:${addedDir}`));
    });
    offLater = b.engine.cross(v, 0.6, (dir) => seen.push(`0.6:${dir}`));

    v.set(1);
    expect(seen).toEqual(["0.2:forward"]);

    seen.length = 0;
    v.set(0);
    expect(seen).toEqual(["added:back", "0.2:back"]);
  });

  it("fires on a smoothed signal in the tick its sampled value passes, not at set", () => {
    const b = bench();
    const v = b.engine.value(0);
    const s = b.engine.smooth(v, { stiffness: 100, damping: 20 });
    const seen: {
      readonly dir: "forward" | "back";
      readonly at: number;
      readonly sample: number;
    }[] = [];
    b.engine.cross(s, 0.5, (dir) => {
      seen.push({ dir, at: b.clock.now(), sample: s.current });
    });

    b.clock.step(16);
    v.set(1);
    expect(seen).toEqual([]);

    let ticks = 0;
    while (b.clock.pending() && ticks < 200) {
      b.clock.step(16);
      ticks += 1;
    }
    expect(seen.length).toBe(1);
    expect(seen[0]?.dir).toBe("forward");
    expect(seen[0]?.sample).toBeGreaterThanOrEqual(0.5);
    expect(seen[0]?.at).toBeGreaterThan(16);
  });

  it("reports a throwing listener on a smoothed signal without stopping the others", () => {
    const b = bench();
    const v = b.engine.value(0);
    const s = b.engine.smooth(v, { stiffness: 100, damping: 20 });
    const boom = new Error("smooth-boom");
    const seen: string[] = [];
    b.engine.cross(s, 0.2, () => {
      seen.push("0.2");
      throw boom;
    });
    b.engine.cross(s, 0.4, (dir) => seen.push(`0.4:${dir}`));

    b.clock.step(16);
    v.set(1);
    expect(() => b.clock.step(60000)).toThrow(boom);
    expect(seen).toEqual(["0.2", "0.4:forward"]);
  });

  it("stops firing after unsubscribe", () => {
    const b = bench();
    const v = b.engine.value(0);
    const seen: string[] = [];
    const off = b.engine.cross(v, 0.5, (dir) => seen.push(dir));

    v.set(1);
    expect(seen).toEqual(["forward"]);
    off();
    off();
    v.set(0);
    v.set(1);
    expect(seen).toEqual(["forward"]);
  });
});
