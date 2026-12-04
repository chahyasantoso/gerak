import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createTimeline,
  createManualClock,
  type Pose,
  type Signal,
  type Writer,
} from "../../src/core/index.ts";
import { hold } from "./fixtures.ts";
import { bench, type Node } from "./bench.ts";

/** Steps the clock frame by frame at `fps` from frame `from` through frame `to`, calling `each` after every frame. */
function frames(
  clock: { readonly to: (time: number) => void },
  fps: number,
  from: number,
  to: number,
  each: (time: number) => void,
): void {
  for (let i = from + 1; i <= to; i += 1) {
    const time = (i * 1000) / fps;
    clock.to(time);
    each(time);
  }
}

function logged(): { readonly log: string[]; readonly writer: Writer<Node> } {
  const log: string[] = [];
  const writer: Writer<Node> = {
    write: (node: Node, _pose: Pose) => {
      log.push(`write ${node.name}`);
    },
    flush: () => {
      log.push("flush");
    },
    detach: () => {},
  };
  return { log, writer };
}

describe("E64: engine.watch and engine.time", () => {
  it("fires on the first tick with the current value, not inside watch", () => {
    const b = bench();
    const v = b.engine.value(3);
    const seen: number[] = [];
    b.engine.watch(v, (n) => seen.push(n));
    expect(seen).toEqual([]);
    b.clock.step(16);
    expect(seen).toEqual([3]);
  });

  it("fires once on the next tick after a set, with the last value, and never on idle ticks", () => {
    const b = bench();
    const v = b.engine.value(0);
    const seen: number[] = [];
    b.engine.watch(v, (n) => seen.push(n));
    b.clock.step(16);
    b.clock.step(16);
    b.clock.step(16);
    expect(seen).toEqual([0]);
    v.set(5);
    b.clock.step(16);
    expect(seen).toEqual([0, 5]);
    v.set(6);
    v.set(7);
    b.clock.step(16);
    expect(seen).toEqual([0, 5, 7]);
    expect(b.clock.pending()).toBe(false);
    v.set(7);
    b.clock.step(16);
    expect(seen).toEqual([0, 5, 7]);
  });

  it("runs after the writes and before the flush, and a tick where only a watch fired flushes", () => {
    const clock = createManualClock(0);
    const { log, writer } = logged();
    const engine = createEngine<Node>({ clock, writer });
    const element = engine.element({ name: "a" }, { x: 0 });
    element.run(hold, { pose: { x: 1 } });
    const v = engine.value(0);
    engine.watch(v, (n) => log.push(`watch ${n}`));
    clock.step(16);
    expect(log.slice(-2)).toEqual(["watch 0", "flush"]);
    expect(log.slice(0, -2).every((line) => line === "write a")).toBe(true);
    expect(log.length).toBeGreaterThan(2);
    log.length = 0;
    v.set(2);
    clock.step(16);
    expect(log).toEqual(["watch 2", "flush"]);
  });

  it("keeps ticking for a watched smoothed value until it lands, ending on the target", () => {
    const b = bench();
    const v = b.engine.value(0);
    const s = b.engine.smooth(v);
    const seen: number[] = [];
    b.engine.watch(s, (n) => seen.push(n));
    b.clock.step(16);
    v.set(100);
    let ticks = 0;
    while (b.clock.pending() && ticks < 10000) {
      b.clock.step(16);
      ticks += 1;
    }
    expect(ticks).toBeGreaterThan(5);
    expect(ticks).toBeLessThan(10000);
    expect(b.clock.pending()).toBe(false);
    expect(seen[seen.length - 1]).toBe(100);
  });

  it("time() is one object, follows the clock and keeps ticking every frame", () => {
    const b = bench();
    const time = b.engine.time();
    expect(b.engine.time()).toBe(time);
    expect(time.current).toBe(0);
    const seen: number[] = [];
    b.engine.watch(time, (n) => seen.push(n));
    frames(b.clock, 62.5, 0, 4, () => {});
    expect(seen).toEqual([16, 32, 48, 64]);
    expect(time.current).toBe(64);
    expect(b.clock.pending()).toBe(true);
  });

  it("gives equal values at the ticks 60 and 30 fps share", () => {
    const run = (fps: number): { readonly smooth: Map<number, number>; readonly set: number[] } => {
      const b = bench();
      const v = b.engine.value(0);
      const s = b.engine.smooth(v);
      const smooth = new Map<number, number>();
      const set: number[] = [];
      b.engine.watch(s, (n) => smooth.set(b.clock.now(), n));
      b.engine.watch(v, (n) => set.push(n));
      let frame = 0;
      const sets = new Map([
        [100, 40],
        [300, -20],
        [500, 80],
        [2000, 80],
      ]);
      for (const [at, n] of sets) {
        const until = (at * fps) / 1000;
        frames(b.clock, fps, frame, until, () => {});
        frame = until;
        v.set(n);
      }
      return { smooth, set };
    };
    const fast = run(60);
    const slow = run(30);
    expect(fast.set).toEqual(slow.set);
    let shared = 0;
    for (const [time, n] of slow.smooth) {
      const match = fast.smooth.get(time);
      if (match === undefined) continue;
      expect(match).toBeCloseTo(n, 9);
      shared += 1;
    }
    expect(shared).toBeGreaterThan(10);
  });

  it("stop ends the calls and the ticking, and is idempotent", () => {
    const b = bench();
    const seen: number[] = [];
    const stop = b.engine.watch(b.engine.time(), (n) => seen.push(n));
    b.clock.step(16);
    stop();
    stop();
    b.clock.step(16);
    expect(seen).toEqual([16]);
    expect(b.clock.pending()).toBe(false);
  });

  it("a throwing fn is stopped; the others run, the flush runs and the error is rethrown", () => {
    const clock = createManualClock(0);
    const { log, writer } = logged();
    const engine = createEngine<Node>({ clock, writer });
    const v = engine.value(1);
    const boom = new Error("boom");
    let thrown = 0;
    engine.watch(v, () => {
      thrown += 1;
      throw boom;
    });
    engine.watch(v, (n) => log.push(`watch ${n}`));
    expect(() => clock.step(16)).toThrow(boom);
    expect(log).toEqual(["watch 1", "flush"]);
    v.set(2);
    clock.step(16);
    expect(thrown).toBe(1);
    expect(log).toEqual(["watch 1", "flush", "watch 2", "flush"]);
  });

  it("time() cannot be a run's time or a lane's weight", () => {
    const b = bench();
    const element = b.engine.element({ name: "a" }, { x: 0 });
    const time: Signal = b.engine.time();
    const message =
      "gerak: engine.time() cannot be a run's time, a lane's weight or a smooth source";
    expect(() => element.run(hold, { pose: { x: 1 } }, { time })).toThrow(new TypeError(message));
    expect(() => element.lane("tilt", { mode: "add", weight: time })).toThrow(
      new TypeError(message),
    );
    // @ts-expect-error time() is a Signal, not a Value, so it is no smooth source.
    expect(() => b.engine.smooth(time)).toThrow(new TypeError(message));
  });

  it("a signal from another engine throws, a value and its time() alike", () => {
    const b = bench();
    const other = bench();
    const element = b.engine.element({ name: "a" }, { x: 0 });
    const notOurs = "gerak: this value was not made by this engine";
    expect(() => b.engine.watch(other.engine.value(0), () => {})).toThrow(new TypeError(notOurs));
    expect(() => b.engine.watch(other.engine.time(), () => {})).toThrow(new TypeError(notOurs));
    expect(() => element.run(hold, { pose: { x: 1 } }, { time: other.engine.time() })).toThrow(
      new TypeError(notOurs),
    );
  });

  it("stop inside fn ends it; a watch made inside fn starts on the next tick; a set inside fn fires next tick", () => {
    const b = bench();
    const v = b.engine.value(0);
    const w = b.engine.value(10);
    const seen: string[] = [];
    const stop = b.engine.watch(v, (n) => {
      seen.push(`v ${n}`);
      stop();
      b.engine.watch(w, (m) => {
        seen.push(`w ${m}`);
        if (m === 10) w.set(11);
      });
    });
    b.clock.step(16);
    expect(seen).toEqual(["v 0"]);
    b.clock.step(16);
    expect(seen).toEqual(["v 0", "w 10"]);
    b.clock.step(16);
    expect(seen).toEqual(["v 0", "w 10", "w 11"]);
    v.set(1);
    b.clock.step(16);
    expect(seen).toEqual(["v 0", "w 10", "w 11"]);
    expect(b.clock.pending()).toBe(false);
  });

  it("a smoothed value the clock jumps past its landing fires once with the target", () => {
    const b = bench();
    const v = b.engine.value(0);
    const s = b.engine.smooth(v);
    const seen: number[] = [];
    b.engine.watch(s, (n) => seen.push(n));
    b.clock.step(16);
    v.set(50);
    b.clock.step(60000);
    expect(seen).toEqual([0, 50]);
    expect(b.clock.pending()).toBe(false);
  });

  it("a tick with a move error and a watch error rethrows the move error", () => {
    const b = bench();
    const moveError = new Error("move");
    const watchError = new Error("watch");
    const element = b.engine.element({ name: "a" }, { x: 0 });
    element.run((t) => {
      if (t > 0) throw moveError;
      return { x: t };
    }, null);
    b.engine.watch(b.engine.value(0), () => {
      throw watchError;
    });
    expect(() => b.clock.step(16)).toThrow(moveError);
  });

  it("a timeline flushes a scrub where only a watch fired, also seeking back, with one watch per build", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    let flushes = 0;
    const counting: Writer<Node> = {
      write: (node, pose) => writer.write(node, pose),
      detach: (node) => writer.detach(node),
      flush: () => {
        flushes += 1;
      },
    };
    const seen: number[] = [];
    const timeline = createTimeline<Node>({
      clock,
      writer: counting,
      ms: 1000,
      build: (engine) => {
        engine.watch(engine.time(), (ms) => seen.push(ms));
      },
    });
    expect(seen).toEqual([0]);
    expect(flushes).toBe(1);
    timeline.seek(500);
    expect(seen).toEqual([0, 500]);
    expect(flushes).toBe(2);
    timeline.seek(200);
    expect(seen).toEqual([0, 500, 200]);
    expect(flushes).toBe(3);
    timeline.seek(300);
    expect(seen).toEqual([0, 500, 200, 300]);
    expect(flushes).toBe(4);
  });
});
