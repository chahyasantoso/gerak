import { describe, expect, it } from "vitest";
import { createCollectingWriter, createManualClock, type Pose } from "../../src/core/index.ts";
import { record, replay } from "../../src/tools/index.ts";
import { bench, drive, frames, type Node } from "../core/bench.ts";
import { fade, glide, shake, slide } from "../core/fixtures.ts";

const REST: Pose = { x: 0, y: 0, opacity: 1 };

describe("E7: replaying recorded calls on a fresh engine with a manual clock gives the same frames", () => {
  it("records a scripted session, replays it, and every frame matches", () => {
    const b = bench();
    const recording = record(b.engine);
    const card: Node = { name: "card" };
    const chip: Node = { name: "chip" };
    const times = frames(60, 1200);
    const el = b.engine.element(card, REST);
    el.lane("wobble", { mode: "add" });
    const run = el.run(glide, { to: { x: 80 } });
    el.run(shake, { amp: 6, period: 250 }, { lane: "wobble" });
    const weight = b.engine.value(1);
    const other = b.engine.element(chip, REST);
    other.lane("lift", { mode: "replace", order: 1, weight });
    other.run(slide, { to: { y: 30 }, ms: 300 }, { at: 200, lane: "lift" });
    drive(
      b.clock,
      times,
      new Map([
        [times[30] ?? 500, () => run.change({ to: { x: 20 } })],
        [times[40] ?? 667, () => weight.set(0.5)],
        [times[50] ?? 833, () => el.remove(fade, { ms: 200 })],
      ]),
    );
    recording.stop();

    expect(recording.calls.length).toBeGreaterThanOrEqual(10);
    expect(b.writer.writes.length).toBeGreaterThan(50);

    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });

    expect(writer.writes).toEqual(b.writer.writes);
    expect(writer.detached).toEqual(b.writer.detached);
  });
});
