import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { easeTo, kick, springTo } from "../../src/moves/index.ts";
import { bench, drive, everyMs, type Node } from "./bench.ts";

const REST: Pose = { x: 0, rotate: 0 };

describe("E94: element.runs() lists the runs an element holds", () => {
  it("gives each run's lane, move name, at and state at the clock's now", () => {
    const b = bench();
    const el = b.engine.element({ name: "card" }, REST);
    el.lane("tap", { mode: "add" });
    el.run(easeTo, { to: { x: 100 }, ms: 200 });
    el.run(kick, { speed: { rotate: 90 } }, { lane: "tap", at: 500 });
    const nudge = el.run((t) => (t > 1000 ? null : { y: t / 100 }), {}, { lane: "nudge" });

    drive(b.clock, everyMs(0, 100));
    expect(el.runs()).toEqual([
      { lane: "main", move: "easeTo", at: 0, state: "running" },
      { lane: "tap", move: "kick", at: 500, state: "waiting" },
      { lane: "nudge", move: "anonymous", at: 0, state: "running" },
    ]);

    nudge.stop();
    drive(b.clock, everyMs(101, 600));
    expect(el.runs()).toEqual([
      { lane: "main", move: "easeTo", at: 0, state: "ended" },
      { lane: "tap", move: "kick", at: 500, state: "running" },
      { lane: "nudge", move: "anonymous", at: 0, state: "stopped" },
    ]);
  });

  it("marks a run on a value ended at the set that makes its move return null", () => {
    const b = bench();
    const el = b.engine.element({ name: "bar" }, REST);
    const scroll = b.engine.value(0);
    el.run((s) => (s > 10 ? null : { x: s }), {}, { time: scroll });
    drive(b.clock, everyMs(0, 20));
    expect(el.runs().map((run) => run.state)).toEqual(["running"]);

    scroll.set(20);
    drive(b.clock, everyMs(21, 40));
    expect(el.runs().map((run) => run.state)).toEqual(["ended"]);
  });

  it("changes no frame when read on every tick", () => {
    const play = (read: boolean): readonly unknown[] => {
      const b = bench();
      const node: Node = { name: "card" };
      const el = b.engine.element(node, REST);
      el.lane("tap", { mode: "add" });
      const script = new Map<number, () => void>([
        [0, () => el.run(springTo, { to: { x: 120 } })],
        [40, () => el.run(kick, { speed: { rotate: 200 } }, { lane: "tap", at: 90 })],
        [150, () => el.run(springTo, { to: { x: 30 } })],
      ]);
      if (read)
        for (const time of everyMs(1, 900)) {
          const call = script.get(time);
          script.set(time, () => {
            el.runs();
            call?.();
            el.runs();
          });
        }
      drive(b.clock, everyMs(0, 900), script);
      return b.writer.writes;
    };
    expect(play(true)).toEqual(play(false));
  });
});
