import { describe, expect, it } from "vitest";
import { createCollectingWriter, createManualClock } from "../../src/core/index.ts";

describe("the collecting writer", () => {
  it("stores a copy of each pose with the time it was written at", () => {
    const clock = createManualClock(3);
    const writer = createCollectingWriter<string>(clock);
    const pose = { x: 1 };
    writer.write("a", pose);
    pose.x = 99;
    clock.to(8);
    writer.detach("a");
    writer.flush?.();

    expect(writer.writes).toEqual([{ time: 3, node: "a", pose: { x: 1 } }]);
    expect(writer.detached).toEqual([{ time: 8, node: "a", keep: false }]);
    expect(writer.flushes).toEqual([8]);
  });

  it("answers the latest pose of a node at or before a time", () => {
    const clock = createManualClock();
    const writer = createCollectingWriter<string>(clock);
    clock.to(10);
    writer.write("a", { x: 1 });
    writer.write("b", { x: 5 });
    clock.to(20);
    writer.write("a", { x: 2 });

    expect(writer.poseAt("a", 9)).toBeUndefined();
    expect(writer.poseAt("a", 15)).toEqual({ x: 1 });
    expect(writer.poseAt("a", 20)).toEqual({ x: 2 });
    expect(writer.poseAt("b", 30)).toEqual({ x: 5 });
  });
});
