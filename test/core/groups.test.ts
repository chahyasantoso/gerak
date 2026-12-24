import { describe, expect, it } from "vitest";
import type { Element, Pose } from "../../src/core/index.ts";
import { follow, springTo } from "../../src/moves/index.ts";
import { record, replay } from "../../src/tools/replay.ts";
import { createCollectingWriter, createManualClock } from "../../src/core/index.ts";
import { bench, type Bench, type Node } from "./bench.ts";
import { slide } from "./fixtures.ts";

const LETTERS: readonly Node[] = ["g", "e", "r", "a", "k"].map((name) => ({ name }));

/** A word whose letters stand as far apart as the page says; counts how often it is laid out. */
function word(b: Bench): {
  readonly page: Element<Node>;
  readonly letters: readonly Element<Node>[];
  readonly count: () => number;
} {
  const page = b.engine.element({ name: "page" }, { gap: 10 });
  let count = 0;
  const letters = b.engine.deriveAll(LETTERS, [page], ({ gap = 0 }) => {
    count += 1;
    return LETTERS.map((_, i) => ({ x: i * gap }));
  });
  return { page, letters, count: () => count };
}

describe("E120: engine.deriveAll", () => {
  it("lays all of its elements out with one call a frame, and none while its inputs rest", () => {
    const b = bench();
    const { page, letters, count } = word(b);
    b.clock.to(100);
    page.run(slide, { to: { gap: 50 }, ms: 160 });
    const before = count();
    for (let i = 1; i <= 10; i += 1) b.clock.step(16);
    expect(count() - before).toBe(10);
    expect(letters.map((letter) => letter.pose().x)).toEqual([0, 50, 100, 150, 200]);
    const rested = count();
    for (let i = 1; i <= 10; i += 1) b.clock.step(16);
    expect(count()).toBe(rested);
  });

  it("gives elements like any other, which take runs of their own", () => {
    const b = bench();
    const { letters } = word(b);
    letters[2]?.lane("hop", { mode: "add" });
    letters[2]?.run(slide, { to: { y: -20 }, ms: 100 }, { lane: "hop" });
    b.clock.to(200);
    expect(letters[2]?.pose()).toEqual({ x: 20, y: -20 });
    letters[2]?.remove({ now: true });
    b.clock.to(300);
    expect(letters[3]?.pose()).toEqual({ x: 30 });
  });

  it("throws when its function returns another number of poses than it has nodes", () => {
    const b = bench();
    const page = b.engine.element({ name: "page" }, { x: 0 });
    expect(() => b.engine.deriveAll(LETTERS, [page], () => [{ x: 1 }])).toThrow(
      "a pose for each of its 5 nodes, got 1",
    );
    expect(b.engine.deriveAll([], [page], () => [])).toEqual([]);
    expect(() => b.engine.deriveAll(LETTERS, [], () => [])).toThrow(RangeError);
  });
});

describe("E120: a group to derive from", () => {
  /** A crowd's rightmost x, and how many stand in it. */
  const edge = (poses: readonly Pose[]): Pose => ({
    x: Math.max(0, ...poses.map((pose) => pose.x ?? 0)),
    count: poses.length,
  });

  it("shows a member in the frame after it joins and no more in the frame after it leaves", () => {
    const b = bench();
    const crowd = b.engine.group();
    const wall = b.engine.derive({ name: "wall" }, [crowd], (poses) => edge(poses));
    b.clock.to(16);
    expect(wall.pose()).toEqual({ x: 0, count: 0 });
    const piece = b.engine.element({ name: "piece" }, { x: 0 });
    crowd.join(piece);
    crowd.join(piece);
    piece.run(slide, { to: { x: 90 }, ms: 100 });
    b.clock.to(200);
    expect(wall.pose()).toEqual({ x: 90, count: 1 });
    crowd.leave(piece);
    crowd.leave(piece);
    b.clock.to(216);
    expect(wall.pose()).toEqual({ x: 0, count: 0 });
  });

  it("wakes what derives from it when a member moves, however long both have rested", () => {
    const b = bench();
    const wallNode: Node = { name: "wall" };
    const crowd = b.engine.group();
    const piece = b.engine.element({ name: "piece" }, { x: 5 });
    crowd.join(piece);
    b.engine.derive(wallNode, [crowd], (poses) => edge(poses));
    for (let i = 1; i <= 20; i += 1) b.clock.step(16);
    piece.run(slide, { to: { x: 90 }, ms: 100 });
    for (let i = 1; i <= 20; i += 1) b.clock.step(16);
    expect(b.writer.poseAt(wallNode, b.clock.now())).toEqual({ x: 90, count: 1 });
  });

  it("lets a removed member out by itself", () => {
    const b = bench();
    const crowd = b.engine.group();
    const piece = b.engine.element({ name: "piece" }, { x: 50 });
    crowd.join(piece);
    const wall = b.engine.derive({ name: "wall" }, [crowd], (poses) => edge(poses));
    b.clock.to(16);
    piece.remove(slide, { to: { x: 80 }, ms: 100 });
    b.clock.to(100);
    expect(wall.pose().count).toBe(1);
    b.clock.to(200);
    b.clock.to(216);
    expect(wall.pose()).toEqual({ x: 0, count: 0 });
    crowd.join(piece);
    b.clock.to(232);
    expect(wall.pose().count).toBe(0);
  });

  it("cuts what derives from it when a member is cut", () => {
    const b = bench();
    const wall: Node = { name: "wall" };
    const crowd = b.engine.group();
    const piece = b.engine.element({ name: "piece" }, { x: 50 });
    b.engine.derive(wall, [crowd], (poses) => edge(poses));
    b.clock.to(16);
    piece.cut();
    b.clock.to(32);
    expect(b.writer.cuts.map((cut) => cut.node.name)).toEqual(["piece"]);
    crowd.join(piece);
    piece.cut();
    b.clock.to(48);
    expect(b.writer.cuts.map((cut) => cut.node.name)).toEqual(["piece", "piece", "wall"]);
  });

  it("refuses a group or a member of another engine", () => {
    const one = bench();
    const other = bench();
    const stranger = other.engine.element({ name: "stranger" }, {});
    expect(() => one.engine.group().join(stranger)).toThrow(RangeError);
    expect(() => one.engine.derive({ name: "wall" }, [other.engine.group()], () => ({}))).toThrow(
      RangeError,
    );
  });

  it("replays joins and leaves to the same poses", () => {
    const b = bench();
    const recording = record(b.engine);
    const page = b.engine.element({ name: "page" }, { x: 0 });
    const crowd = b.engine.group();
    b.engine.deriveAll(LETTERS, [page, crowd], (at, poses) =>
      LETTERS.map((_, i) => ({ x: (at.x ?? 0) + i * (edge(poses).x ?? 0) })),
    );
    const times: number[] = [];
    const step = (n: number): void => {
      for (let i = 0; i < n; i += 1) {
        b.clock.step(16);
        times.push(b.clock.now());
      }
    };
    const pieces = [0, 1].map((i) => b.engine.element({ name: `piece ${i}` }, { x: 0 }));
    for (const piece of pieces) {
      crowd.join(piece);
      piece.run(springTo, { to: { x: 60 } });
      step(9);
    }
    if (pieces[0] !== undefined) crowd.leave(pieces[0]);
    page.run(springTo, { to: { x: 30 } });
    step(20);
    pieces[1]?.remove({ now: true });
    step(20);

    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    replay(recording.calls, { clock, writer, times });
    expect(writer.writes.length).toBeGreaterThan(100);
    expect(writer.writes).toEqual(b.writer.writes);
  });
});

describe("E121: engine.dispose", () => {
  it("asks for no frame and writes nothing more, whatever is called on it after", () => {
    const b = bench();
    const cardNode: Node = { name: "card" };
    const card = b.engine.element(cardNode, { x: 0 });
    const chip = b.engine.element({ name: "chip" }, { x: 0 });
    const run = card.run(springTo, { to: { x: 100 } });
    chip.run(follow, { target: card });
    const progress = b.engine.value(0);
    const time = b.engine.pausableTime();
    const crowd = b.engine.group();
    let heard = 0;
    const hear = (): void => {
      heard += 1;
    };
    b.engine.watch(progress, hear);
    b.engine.cross(progress, 1, hear);
    b.engine.onCall(hear);
    b.clock.to(50);
    const writes = b.writer.writes.length;
    heard = 0;

    b.engine.dispose();
    b.engine.dispose();
    b.clock.to(100);
    run.change({ to: { x: 5 } });
    run.stop();
    card.run(springTo, { to: { x: 20 } });
    card.release("main", { ms: 100 });
    card.cut();
    card.remove();
    progress.set(5);
    time.pause();
    crowd.join(card);
    b.engine.reduceMotion(true);
    b.engine.draw();
    b.clock.to(200);
    expect(b.clock.pending()).toBe(false);
    expect(b.writer.writes).toHaveLength(writes);
    expect(b.writer.detached).toEqual([]);
    expect(heard).toBe(0);
    expect(card.pose()).toEqual(b.writer.poseAt(cardNode, 200));
  });
});
