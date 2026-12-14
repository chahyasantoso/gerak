import { describe, expect, it } from "vitest";
import type { Move, Pose, Start, World } from "../../src/core/index.ts";
import { arc, ease, easeTo, kick, oscillate, springTo, throwOut } from "../../src/moves/index.ts";
import {
  bench,
  drive,
  everyMs,
  frames,
  largestSpeedStep,
  largestStep,
  read,
  track,
  type Node,
} from "../core/bench.ts";

const NO_WORLD: World = {
  poseOf: () => {
    throw new Error("these moves read no other element");
  },
};

function start(pose: Pose, speed: Pose = {}): Start {
  return { at: 0, pose, speed, mode: "replace" };
}

function at<P>(move: Move<P>, t: number, from: Start, params: P): Pose {
  const pose = move(t, from, params, NO_WORLD);
  if (pose === null) throw new Error(`the move returned null at ${t}`);
  return pose;
}

/** Speed in units per second at `t`, from a 0.01 ms step forward. */
function speedAt<P>(move: Move<P>, t: number, from: Start, params: P, name: string): number {
  const now = at(move, t, from, params)[name] ?? 0;
  const next = at(move, t + 0.01, from, params)[name] ?? 0;
  return (next - now) * 100000;
}

/** The first whole ms at which the move returns null, and that it stays null after it. */
function endOf<P>(move: Move<P>, from: Start, params: P): number {
  let t = 0;
  while (move(t, from, params, NO_WORLD) !== null) t += 1;
  for (const later of [t + 1, t + 10, t + 1000])
    expect(move(later, from, params, NO_WORLD)).toBeNull();
  return t;
}

describe("springTo", () => {
  const from = start({ x: 10, opacity: 0.2 }, { x: 300, opacity: -1 });
  const params = { to: { x: 100, opacity: 1 } };

  it("starts where the element is and as fast as it moves", () => {
    expect(at(springTo, 0, from, params).x).toBeCloseTo(10, 12);
    expect(at(springTo, 0, from, params).opacity).toBeCloseTo(0.2, 12);
    expect(speedAt(springTo, 0, from, params, "x")).toBeCloseTo(300, 0);
    expect(speedAt(springTo, 0, from, params, "opacity")).toBeCloseTo(-1, 1);
  });

  it("lands on its target exactly, holds it 1 ms, and then returns null for good", () => {
    const end = endOf(springTo, from, params);
    expect(end).toBeGreaterThan(300);
    expect(at(springTo, end - 1, from, params)).toEqual({ x: 100, opacity: 1 });
    expect(Math.abs((at(springTo, end - 2, from, params).x ?? 0) - 100)).toBeLessThan(0.01);
  });

  it("rings past its target when lightly damped", () => {
    const light = { to: { x: 100 }, damping: 6 };
    const peak = Math.max(
      ...everyMs(0, 800).map((t) => at(springTo, t, start({ x: 0 }), light).x ?? 0),
    );
    expect(peak).toBeGreaterThan(110);
  });

  it("finishes at once when already there and still", () => {
    const still = start({ x: 5 });
    expect(at(springTo, 0, still, { to: { x: 5 } })).toEqual({ x: 5 });
    expect(springTo(1, still, { to: { x: 5 } }, NO_WORLD)).toBeNull();
  });
});

describe("kick", () => {
  const from = start({ rotate: 4 }, { rotate: 0 });
  const params = { speed: { rotate: 400 } };

  it("leaves home in the kick's direction and settles back on it exactly", () => {
    expect(at(kick, 0, from, params).rotate).toBe(4);
    expect(at(kick, 30, from, params).rotate ?? 0).toBeGreaterThan(5);
    const end = endOf(kick, from, params);
    expect(at(kick, end - 1, from, params)).toEqual({ rotate: 4 });
  });

  it("adds to the speed the property already had", () => {
    const moving = start({ x: 0 }, { x: -100 });
    expect(speedAt(kick, 0, moving, { speed: { x: 400 } }, "x")).toBeCloseTo(300, 0);
  });

  it("E72: settles on `rest` when given, so a knock on a knock still ringing comes back to it", () => {
    const ringing = start({ y: -0.2 }, { y: 3 });
    const knock = { speed: { y: -0.9 }, rest: { y: 0 } };
    const end = endOf(kick, ringing, knock);
    expect(at(kick, 0, ringing, knock)).toEqual({ y: -0.2 });
    expect(at(kick, end - 1, ringing, knock)).toEqual({ y: 0 });
    expect(
      at(kick, endOf(kick, ringing, { speed: { y: -0.9 } }) - 1, ringing, { speed: { y: -0.9 } }),
    ).toEqual({ y: -0.2 });
  });

  it("ignores `rest` keys it does not kick", () => {
    const end = endOf(kick, from, { ...params, rest: { x: 5 } });
    expect(at(kick, end - 1, from, { ...params, rest: { x: 5 } })).toEqual({ rotate: 4 });
  });

  it("E88: with no `rest`, settles at the identity in an add lane and where it began in a replace lane", () => {
    const knock = { speed: { scale: 0.9 } };
    const added: Start = { at: 0, pose: { scale: 1.05 }, speed: { scale: 0.3 }, mode: "add" };
    const replaced: Start = { ...added, mode: "replace" };
    expect(at(kick, 0, added, knock)).toEqual({ scale: 1.05 });
    expect(at(kick, endOf(kick, added, knock) - 1, added, knock)).toEqual({ scale: 1 });
    expect(at(kick, endOf(kick, replaced, knock) - 1, replaced, knock)).toEqual({ scale: 1.05 });
    const rested = { ...knock, rest: { scale: 2 } };
    expect(at(kick, endOf(kick, added, rested) - 1, added, rested)).toEqual({ scale: 2 });
  });
});

describe("E87: a key missing from a start built by hand is its identity", () => {
  const empty = start({});

  it("kick begins scale and opacity at 1 and x at 0", () => {
    const knock = { speed: { scale: 1, opacity: 1, x: 1 } };
    expect(at(kick, 0, empty, knock)).toEqual({ scale: 1, opacity: 1, x: 0 });
  });

  it("springTo begins scale at 1", () => {
    expect(at(springTo, 0, empty, { to: { scale: 1.2 } }).scale).toBeCloseTo(1, 12);
  });

  it("oscillate swings scale around 1", () => {
    expect(at(oscillate, 0, empty, { by: { scale: 0.1 }, ms: 400 }).scale).toBeCloseTo(1, 12);
    expect(at(oscillate, 100, empty, { by: { scale: 0.1 }, ms: 400 }).scale).toBeCloseTo(1.1, 12);
  });
});

describe("easeTo", () => {
  const from = start({ x: 0, scale: 1 });
  const params = { to: { x: 80, scale: 2 }, ms: 400, ease: ease.quadOut };

  it("follows its curve from where the element is", () => {
    expect(at(easeTo, 0, from, params)).toEqual({ x: 0, scale: 1 });
    expect(at(easeTo, 200, from, params).x).toBeCloseTo(80 * ease.quadOut(0.5), 9);
  });

  it("ends exactly at `ms`, holds 1 ms, and then returns null for good", () => {
    expect(at(easeTo, 400, from, params)).toEqual({ x: 80, scale: 2 });
    expect(at(easeTo, 400.9, from, params)).toEqual({ x: 80, scale: 2 });
    expect(endOf(easeTo, from, params)).toBe(401);
  });

  it("refuses a duration that is not above 0", () => {
    expect(() => easeTo(0, from, { to: { x: 1 }, ms: 0 }, NO_WORLD)).toThrow(RangeError);
  });

  it("starts a property absent from start.pose from its identity, not its target", () => {
    const empty = start({});
    const mid = at(easeTo, 200, empty, {
      to: { opacity: 0, scale: 2, x: 100 },
      ms: 400,
      ease: ease.linear,
    });
    expect(mid.opacity).toBeCloseTo(0.5, 9);
    expect(mid.scale).toBeCloseTo(1.5, 9);
    expect(mid.x).toBeCloseTo(50, 9);
  });
});

describe("arc", () => {
  const from = start({ x: 0, y: 0 }, { x: 200, y: 0 });
  const params = { to: { x: 120, y: 40 }, ms: 500, height: 60 };

  it("leaves at the speed the element already had in x", () => {
    expect(at(arc, 0, from, params)).toEqual({ x: 0, y: 0 });
    expect(speedAt(arc, 0, from, params, "x")).toBeCloseTo(200, 0);
  });

  it("lifts above the straight line by about its height at the middle", () => {
    const middle = at(arc, 250, from, params);
    expect(middle.y ?? 0).toBeCloseTo(20 - 60, 0);
  });

  it("arrives exactly, at rest, and then returns null", () => {
    expect(at(arc, 500, from, params)).toEqual({ x: 120, y: 40 });
    expect(Math.abs(speedAt(arc, 499.98, from, params, "x"))).toBeLessThan(1);
    expect(endOf(arc, from, params)).toBe(501);
  });

  it("adds no speed in y at either end, whatever its height", () => {
    const falling = start({ x: 0, y: 0 }, { x: 0, y: 90 });
    const high = { to: { x: 100, y: 0 }, ms: 500, height: 200 };
    expect(speedAt(arc, 0, falling, high, "y")).toBeCloseTo(90, 0);
    expect(Math.abs(speedAt(arc, 499.98, falling, high, "y"))).toBeLessThan(1);
  });
});

describe("bad params", () => {
  const from = start({ x: 0, y: 0 });

  it("refuse a spring that never settles", () => {
    expect(() => springTo(0, from, { to: { x: 1 }, damping: 0 }, NO_WORLD)).toThrow(RangeError);
    expect(() => kick(0, from, { speed: { x: 1 }, damping: 0 }, NO_WORLD)).toThrow(RangeError);
    expect(() => springTo(0, start({ x: 1 }), { to: { x: 1 }, stiffness: -1 }, NO_WORLD)).toThrow(
      RangeError,
    );
  });

  it("refuse numbers that are not finite, instead of drawing NaN", () => {
    expect(() => springTo(0, from, { to: { x: Number.NaN } }, NO_WORLD)).toThrow(RangeError);
    expect(() => kick(0, from, { speed: { x: Number.POSITIVE_INFINITY } }, NO_WORLD)).toThrow(
      RangeError,
    );
    expect(() => kick(0, from, { speed: { x: 1 }, rest: { x: Number.NaN } }, NO_WORLD)).toThrow(
      RangeError,
    );
    expect(() => easeTo(0, from, { to: { x: Number.NaN }, ms: 100 }, NO_WORLD)).toThrow(RangeError);
    expect(() => arc(0, from, { to: { x: 1 }, ms: 100, height: Number.NaN }, NO_WORLD)).toThrow(
      RangeError,
    );
    expect(() => throwOut(0, from, { vx: Number.NaN, vy: 0, ms: 100 }, NO_WORLD)).toThrow(
      RangeError,
    );
  });
});

describe("throwOut", () => {
  const from = start({ x: 10, y: 0, opacity: 1, rotate: 0 }, { x: 50, y: 0 });
  const params = { vx: 100, vy: -400, gravity: 1000, spin: 90, ms: 600 };

  it("flies with its own speed plus the throw's, and falls under gravity", () => {
    expect(at(throwOut, 0, from, params)).toEqual({ x: 10, y: 0, rotate: 0, opacity: 1 });
    expect(speedAt(throwOut, 0, from, params, "x")).toBeCloseTo(150, 0);
    const y = (t: number) => at(throwOut, t, from, params).y ?? 0;
    expect((y(200) - 2 * y(100) + y(0)) / 0.01).toBeCloseTo(1000, 6);
  });

  it("turns by its spin and fades out by its end", () => {
    expect(at(throwOut, 300, from, params).rotate).toBeCloseTo(27, 9);
    expect(at(throwOut, 600, from, params).opacity).toBe(0);
    expect(endOf(throwOut, from, params)).toBe(601);
  });

  it("leaves rotate and opacity alone when it has no spin and no fade", () => {
    expect(Object.keys(at(throwOut, 10, from, { vx: 0, vy: 0, ms: 100, fade: false }))).toEqual([
      "x",
      "y",
    ]);
  });
});

describe("the moves on the engine", () => {
  it("three springTo runs 80 ms apart keep pose and speed continuous", () => {
    const b = bench();
    const node: Node = { name: "spring" };
    const rest: Pose = { x: 0 };
    const el = b.engine.element(node, rest);
    const soft = { stiffness: 60, damping: 2 * Math.sqrt(60) };
    el.run(springTo, { to: { x: 60 }, ...soft });
    const ms = everyMs(0, 2000);
    drive(
      b.clock,
      ms,
      new Map([
        [80, () => el.run(springTo, { to: { x: -40 }, ...soft })],
        [160, () => el.run(springTo, { to: { x: 80 }, ...soft })],
      ]),
    );
    const xs = track(b, node, "x", ms, rest);

    expect(Math.max(...xs)).toBeGreaterThan(70);
    expect(largestStep(xs)).toBeLessThan(0.5);
    expect(largestSpeedStep(xs)).toBeLessThan(0.02);
  });

  it("an arc re-targeted mid-flight keeps pose and speed continuous", () => {
    const b = bench();
    const node: Node = { name: "cookie" };
    const rest: Pose = { x: 0, y: 0 };
    const el = b.engine.element(node, rest);
    const flight = el.run(arc, { to: { x: 120, y: 40 }, ms: 600, height: 50 });
    const ms = everyMs(0, 1200);
    drive(
      b.clock,
      ms,
      new Map([[250, () => flight.change({ to: { x: 60, y: 40 }, ms: 500, height: 20 })]]),
    );
    for (const name of ["x", "y"]) {
      const values = track(b, node, name, ms, rest);
      expect(largestStep(values), name).toBeLessThan(0.5);
      expect(largestSpeedStep(values), name).toBeLessThan(0.02);
    }
    expect(read(b, node, "x", 1200, rest)).toBe(60);
  });

  it("each move that ends rests exactly on its end pose, whatever the frame rate", () => {
    const cases: [
      string,
      (el: ReturnType<ReturnType<typeof bench>["engine"]["element"]>) => void,
      Pose,
    ][] = [
      ["springTo", (el) => el.run(springTo, { to: { x: 33.3 } }), { x: 33.3 }],
      ["kick", (el) => el.run(kick, { speed: { x: 500 } }), { x: 0 }],
      ["easeTo", (el) => el.run(easeTo, { to: { x: 33.3 }, ms: 333.3 }), { x: 33.3 }],
      [
        "arc",
        (el) => el.run(arc, { to: { x: 33.3, y: 7 }, ms: 333.3, height: 20 }),
        { x: 33.3, y: 7 },
      ],
    ];
    for (const [name, begin, end] of cases)
      for (const hz of [60, 144]) {
        const b = bench();
        const node: Node = { name };
        const rest: Pose = { x: 0, y: 0 };
        begin(b.engine.element(node, rest));
        drive(b.clock, frames(hz, 3000));
        for (const [key, value] of Object.entries(end))
          expect(read(b, node, key, 3000, rest), `${name} at ${hz} Hz`).toBe(value);
        expect(b.clock.pending(), `${name} at ${hz} Hz`).toBe(false);
      }
  });
});
