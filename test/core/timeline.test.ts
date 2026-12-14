import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createManualClock,
  createTimeline,
  type Clock,
  type Engine,
  type Pose,
  type Writer,
} from "../../src/core/index.ts";
import { easeTo, follow, oscillate, springTo } from "../../src/moves/index.ts";

interface Node {
  readonly name: string;
}

const LEADER: Node = { name: "leader" };
const FOLLOWER: Node = { name: "follower" };
const MS = 1000;
const TARGET = 600;

function buildScene(engine: Engine<Node>): void {
  const leader = engine.element(LEADER, { x: 0, y: 0, opacity: 1 });
  const follower = engine.element(FOLLOWER, { x: 0, y: 0, opacity: 1 });
  leader.lane("hover", { mode: "replace", order: 2 });
  leader.lane("wobble", { mode: "add", order: 3 });

  leader.run(springTo, { to: { x: 180 } });
  leader.run(easeTo, { to: { y: 90 }, ms: 400 }, { at: 150 });
  leader.run(easeTo, { to: { opacity: 0.4 }, ms: 100 }, { lane: "hover", at: 100 });
  leader.release("hover", { ms: 200, at: 350 });
  leader.run(oscillate, { by: { y: 12 }, ms: 250 }, { lane: "wobble" });
  follower.run(follow, { target: leader, offset: { x: 20, y: -10 }, ms: 180 });
}

function lastPoses(writer: ReturnType<typeof createCollectingWriter<Node>>): {
  leader: Pose | undefined;
  follower: Pose | undefined;
} {
  return {
    leader: writer.poseAt(LEADER, Number.POSITIVE_INFINITY),
    follower: writer.poseAt(FOLLOWER, Number.POSITIVE_INFINITY),
  };
}

function playAtFps(fps: number, until: number, loop = false): ReturnType<typeof lastPoses> {
  const clock = createManualClock(0);
  const writer = createCollectingWriter<Node>(clock);
  const timeline = createTimeline({ clock, writer, ms: MS, loop, build: buildScene });
  timeline.play();
  const steps = Math.round((until * fps) / 1000);
  for (let i = 1; i <= steps; i += 1) clock.to((i * 1000) / fps);
  return lastPoses(writer);
}

describe("E28: createTimeline", () => {
  it("shows the same pose on every node at T across 60 fps, 30 fps, direct seek, seek back, and k loops", () => {
    const at60 = playAtFps(60, TARGET);
    const at30 = playAtFps(30, TARGET);

    const directClock = createManualClock(0);
    const directWriter = createCollectingWriter<Node>(directClock);
    const direct = createTimeline({
      clock: directClock,
      writer: directWriter,
      ms: MS,
      build: buildScene,
    });
    direct.seek(TARGET);
    const atDirect = lastPoses(directWriter);

    const backClock = createManualClock(0);
    const backWriter = createCollectingWriter<Node>(backClock);
    const back = createTimeline({
      clock: backClock,
      writer: backWriter,
      ms: MS,
      build: buildScene,
    });
    back.seek(900);
    back.seek(TARGET);
    const atBack = lastPoses(backWriter);

    const looped = playAtFps(60, 3 * MS + TARGET, true);

    expect(at60.leader).toBeDefined();
    expect(at60.follower).toBeDefined();
    expect(at60.leader?.x ?? 0).toBeGreaterThan(50);
    expect(at60.follower?.x ?? 0).toBeGreaterThan(50);

    expect(at30).toEqual(at60);
    expect(atDirect).toEqual(at60);
    expect(atBack).toEqual(at60);
    expect(looped).toEqual(at60);
  });

  it("detaches a node only an earlier build wrote once, and flushes at most once per show after detaches", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
      flush: () => log.push("flush"),
    };
    let buildCount = 0;
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        buildCount += 1;
        const a = engine.element("a", { x: 0 });
        a.run(easeTo, { to: { x: 100 }, ms: 400 });
        if (buildCount === 1) engine.element("orphan", { x: 0 });
      },
    });

    expect(log.filter((e) => e === "flush")).toHaveLength(1);
    expect(log[log.length - 1]).toBe("flush");
    log.length = 0;

    timeline.seek(200);
    expect(log.filter((e) => e === "flush")).toHaveLength(1);
    expect(log.filter((e) => e === "detach:orphan")).toHaveLength(0);
    log.length = 0;

    // Seeking backwards rebuilds; build 2 does not write "orphan", so it is detached once before flush.
    timeline.seek(100);
    expect(log.filter((e) => e === "detach:orphan")).toHaveLength(1);
    expect(log.filter((e) => e === "flush")).toHaveLength(1);
    expect(log.indexOf("detach:orphan")).toBeLessThan(log.indexOf("flush"));
    log.length = 0;

    // Another rebuild does not detach "orphan" again.
    timeline.seek(50);
    expect(log.filter((e) => e === "detach:orphan")).toHaveLength(0);
    expect(log.filter((e) => e === "flush")).toHaveLength(1);
  });

  it("detaches once a node the previous build wrote and the new build removes", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
    };
    let buildCount = 0;
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        buildCount += 1;
        const a = engine.element("a", { x: 0 });
        if (buildCount > 1) a.remove();
      },
    });

    timeline.seek(200);
    log.length = 0;
    timeline.seek(100);

    expect(log.filter((e) => e === "detach:a")).toHaveLength(1);
  });

  it("completes orphan detaches, flush and time update when a scene throws", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
      flush: () => log.push("flush"),
    };
    let buildCount = 0;
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        buildCount += 1;
        const good = engine.element("good", { x: 0 });
        good.run(easeTo, { to: { x: 100 }, ms: 400 });
        if (buildCount === 1) {
          engine.element("orphan", { x: 0 });
        } else {
          const bad = engine.element("bad", { x: 0 });
          bad.run((t) => {
            if (t >= 100) throw new Error("boom");
            return { x: t };
          }, {});
        }
      },
    });

    timeline.seek(200);
    log.length = 0;

    expect(() => timeline.seek(150)).toThrow("boom");
    expect(timeline.time).toBe(150);
    expect(log.filter((e) => e === "detach:orphan")).toHaveLength(1);
    expect(log.filter((e) => e === "flush")).toHaveLength(1);
    expect(log.indexOf("detach:orphan")).toBeLessThan(log.indexOf("flush"));
  });

  it("leaves one tick waiting across play, pause, play in one frame", () => {
    const base = createManualClock(0);
    let scheduledCount = 0;
    const clock: Clock = {
      now: () => base.now(),
      schedule: (tick) => {
        scheduledCount += 1;
        base.schedule(tick);
      },
    };
    const writer = createCollectingWriter<string>(base);
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        engine.element("a", { x: 0 }).run(easeTo, { to: { x: 100 }, ms: 400 });
      },
    });

    timeline.play();
    timeline.pause();
    timeline.play();

    expect(scheduledCount).toBe(1);
    expect(timeline.playing).toBe(true);

    base.step(100);
    expect(timeline.time).toBe(100);
    expect(scheduledCount).toBe(2);
  });

  it("keeps its anchor when play is called while playing", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        engine.element("a", { x: 0 }).run(easeTo, { to: { x: 100 }, ms: 400 });
      },
    });

    timeline.play();
    clock.step(100);
    clock.set(150);
    timeline.play();
    clock.to(200);

    expect(timeline.time).toBe(200);
  });

  it("stops at ms without loop, notifies listeners with playing false, and leaves the page clock idle", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const timeline = createTimeline({
      clock,
      writer,
      ms: 300,
      build: (engine) => {
        engine.element("a", { x: 0 }).run(easeTo, { to: { x: 100 }, ms: 300 });
      },
    });

    const events: { time: number; playing: boolean }[] = [];
    timeline.onTime((time) => events.push({ time, playing: timeline.playing }));

    timeline.play();
    clock.step(150);
    clock.step(200);

    expect(timeline.playing).toBe(false);
    expect(timeline.time).toBe(300);
    expect(clock.pending()).toBe(false);
    expect(events[events.length - 1]).toEqual({ time: 300, playing: false });

    // Playing again from ms without loop restarts from 0.
    timeline.play();
    expect(timeline.playing).toBe(true);
    expect(timeline.time).toBe(0);
    expect(clock.pending()).toBe(true);
  });

  it("rejects non-finite seek times and invalid ms, and clamps seek to [0, ms]", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const build = (engine: Engine<string>) => {
      engine.element("a", { x: 0 });
    };

    expect(() => createTimeline({ clock, writer, ms: 0, build })).toThrow(RangeError);
    expect(() => createTimeline({ clock, writer, ms: -10, build })).toThrow(RangeError);
    expect(() => createTimeline({ clock, writer, ms: Number.NaN, build })).toThrow(RangeError);
    expect(() => createTimeline({ clock, writer, ms: Number.POSITIVE_INFINITY, build })).toThrow(
      RangeError,
    );

    const timeline = createTimeline({ clock, writer, ms: 400, build });
    expect(() => timeline.seek(Number.NaN)).toThrow(RangeError);
    expect(() => timeline.seek(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => timeline.seek(Number.NEGATIVE_INFINITY)).toThrow(RangeError);

    timeline.seek(-50);
    expect(timeline.time).toBe(0);
    timeline.seek(999);
    expect(timeline.time).toBe(400);
  });
});

interface RegisteredTimeline {
  readonly ms: number;
  readonly loop: boolean;
  poses(): Record<string, Pose>;
  cuts(): string[];
}

function readRegisteredTimelines(): RegisteredTimeline[] {
  const raw: unknown = Reflect.get(globalThis, "__gerakTimelines");
  if (!Array.isArray(raw)) return [];
  const out: RegisteredTimeline[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const ms: unknown = Reflect.get(item, "ms");
    const loop: unknown = Reflect.get(item, "loop");
    const posesFn: unknown = Reflect.get(item, "poses");
    const cutsFn: unknown = Reflect.get(item, "cuts");
    if (typeof ms === "number" && typeof loop === "boolean" && typeof posesFn === "function") {
      out.push({
        ms,
        loop,
        poses: () => {
          const res: unknown = Reflect.apply(posesFn, item, []);
          return typeof res === "object" && res !== null
            ? Object.fromEntries(Object.entries(res))
            : {};
        },
        cuts: () => {
          if (typeof cutsFn !== "function") return [];
          const res: unknown = Reflect.apply(cutsFn, item, []);
          return Array.isArray(res)
            ? res.filter((entry): entry is string => typeof entry === "string")
            : [];
        },
      });
    }
  }
  return out;
}

describe("E80: timeline registration and poses()", () => {
  it("registers on globalThis.__gerakTimelines with ms, loop and poses()", () => {
    const before = readRegisteredTimelines().length;
    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    createTimeline({
      clock,
      writer,
      ms: 400,
      loop: true,
      build: (engine) => {
        engine.element({ name: "dot" }, { x: 10 });
      },
    });
    const list = readRegisteredTimelines();
    expect(list.length).toBe(before + 1);
    const entry = list.at(-1);
    expect(entry?.ms).toBe(400);
    expect(entry?.loop).toBe(true);
    expect(entry?.poses()).toEqual({ "dot#1": { x: 10 } });
  });

  it("keys poses by id, else name, else node, counting same labels from 1", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<object>(clock);
    const byId = { id: "hero", name: "ignored" };
    const byId2 = { id: "hero" };
    const byName = { name: "box" };
    const byNameEmptyId = { id: "", name: "box" };
    const plain = {};
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        engine.element(byId, { x: 1 }).run(easeTo, { to: { x: 101 }, ms: 500 });
        engine.element(byId2, { x: 2 });
        engine.element(byName, { y: 3 });
        engine.element(byNameEmptyId, { y: 4 });
        engine.element(plain, { opacity: 0.5 });
      },
    });
    const entry = readRegisteredTimelines().at(-1);
    expect(entry).toBeDefined();
    timeline.seek(500);
    expect(entry?.poses()).toEqual({
      "hero#1": { x: 101 },
      "hero#2": { x: 2 },
      "box#1": { y: 3 },
      "box#2": { y: 4 },
      "node#1": { opacity: 0.5 },
    });
  });

  it("clears poses from an earlier build on backward seek rebuild", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<Node>(clock);
    let buildCount = 0;
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        buildCount += 1;
        engine.element({ name: "kept" }, { x: buildCount * 10 });
        if (buildCount === 1) engine.element({ name: "onlyFirst" }, { x: 99 });
      },
    });
    const entry = readRegisteredTimelines().at(-1);
    expect(entry?.poses()).toEqual({
      "kept#1": { x: 10 },
      "onlyFirst#1": { x: 99 },
    });

    timeline.seek(200);
    timeline.seek(100);
    expect(entry?.poses()).toEqual({
      "kept#1": { x: 20 },
    });
  });

  it("forwards cut to the writer before write, lists t=0 cuts in cuts(), and clears on rebuild", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<Node> = {
      write: (node) => log.push(`write:${node.name}`),
      detach: (node) => log.push(`detach:${node.name}`),
      cut: (node) => log.push(`cut:${node.name}`),
    };
    let buildCount = 0;
    const timeline = createTimeline({
      clock,
      writer,
      ms: 500,
      build: (engine) => {
        buildCount += 1;
        const a = engine.element({ name: "a" }, { x: 0 });
        const b = engine.element({ name: "b" }, { x: 0 });
        if (buildCount === 1) a.cut();
        a.run(easeTo, { to: { x: 100 }, ms: 400 });
        b.run(easeTo, { to: { x: 100 }, ms: 400 });
        // Cut b later (not at scene time 0)
        let cutLater = false;
        b.run(
          (t) => {
            if (t >= 100 && !cutLater) {
              cutLater = true;
              b.cut();
            }
            return { x: t };
          },
          {},
          { lane: "later" },
        );
      },
    });
    const entry = readRegisteredTimelines().at(-1);
    const cutAt = log.indexOf("cut:a");
    expect(cutAt).toBeGreaterThanOrEqual(0);
    expect(log[cutAt + 1]).toBe("write:a");
    expect(entry?.cuts()).toEqual(["a#1"]);

    // Advancing past 100ms triggers b.cut() at t > 0, which must not appear in cuts().
    timeline.seek(200);
    expect(entry?.cuts()).toEqual(["a#1"]);

    // Backward seek rebuilds without a.cut(), clearing cuts().
    timeline.seek(100);
    expect(entry?.cuts()).toEqual([]);
  });
});

describe("E86: timeline kept places, stable labels, and dispose", () => {
  interface PlaceItem {
    readonly name: string;
    readonly placeholder?: boolean;
  }

  function createPlaceWriter(parent: PlaceItem[]) {
    const places = new Map<PlaceItem, PlaceItem>();
    const lastPoses = new Map<PlaceItem, Pose>();
    const detaches: Array<{ node: PlaceItem; keep: boolean }> = [];
    let disposed = false;
    const writer: Writer<PlaceItem> = {
      write: (node, pose) => {
        const placeholder = places.get(node);
        if (placeholder !== undefined) {
          places.delete(node);
          const idx = parent.indexOf(placeholder);
          if (idx !== -1) parent[idx] = node;
        }
        lastPoses.set(node, { ...pose });
      },
      detach: (node, options) => {
        const keep = options?.keep === true;
        detaches.push({ node, keep });
        if (keep) {
          if (places.has(node)) return;
          const idx = parent.indexOf(node);
          if (idx !== -1) {
            const placeholder: PlaceItem = { name: `placeholder:${node.name}`, placeholder: true };
            parent[idx] = placeholder;
            places.set(node, placeholder);
          }
          return;
        }
        const placeholder = places.get(node);
        if (placeholder !== undefined) {
          places.delete(node);
          const idx = parent.indexOf(placeholder);
          if (idx !== -1) parent.splice(idx, 1);
        } else {
          const idx = parent.indexOf(node);
          if (idx !== -1) parent.splice(idx, 1);
        }
      },
      dispose: () => {
        disposed = true;
      },
    };
    return { writer, lastPoses, detaches, wasDisposed: () => disposed };
  }

  it("keeps a removed node's place across seek-back and reproduces the same poses", () => {
    const a: PlaceItem = { name: "a" };
    const b: PlaceItem = { name: "b" };
    const c: PlaceItem = { name: "c" };
    const parent: PlaceItem[] = [a, b, c];
    const pw = createPlaceWriter(parent);
    const clock = createManualClock(0);

    const build = (engine: Engine<PlaceItem>): void => {
      engine.element(a, { x: 0 });
      const eb = engine.element(b, { x: 0 });
      engine.element(c, { x: 0 });
      eb.run(easeTo, { to: { x: 100 }, ms: 500 });
      eb.remove({ at: 400 });
    };

    const timeline = createTimeline({ clock, writer: pw.writer, ms: 800, build });

    timeline.seek(600);
    expect(parent[0]).toBe(a);
    expect(parent[1]?.placeholder).toBe(true);
    expect(parent[2]).toBe(c);
    expect(pw.detaches).toEqual([{ node: b, keep: true }]);

    timeline.seek(200);
    expect(parent).toEqual([a, b, c]);

    const freshParent: PlaceItem[] = [a, b, c];
    const freshPw = createPlaceWriter(freshParent);
    const fresh = createTimeline({
      clock: createManualClock(0),
      writer: freshPw.writer,
      ms: 800,
      build,
    });
    fresh.seek(200);
    expect(pw.lastPoses.get(b)).toEqual(freshPw.lastPoses.get(b));

    timeline.seek(600);
    expect(parent[1]?.placeholder).toBe(true);
    timeline.seek(200);
    expect(parent).toEqual([a, b, c]);
    expect(pw.lastPoses.get(b)).toEqual(freshPw.lastPoses.get(b));
  });

  it("matches exit poses and detach time with remove({ at }) vs cross(time, at)", () => {
    const node: PlaceItem = { name: "box" };
    const clockA = createManualClock(0);
    const writerA = createCollectingWriter<PlaceItem>(clockA);
    const timelineA = createTimeline({
      clock: clockA,
      writer: writerA,
      ms: 800,
      build: (engine) => {
        const el = engine.element(node, { x: 0, opacity: 1 });
        el.run(easeTo, { to: { x: 100 }, ms: 600 });
        el.remove(easeTo, { to: { opacity: 0 }, ms: 100 }, { at: 400 });
      },
    });

    const clockB = createManualClock(0);
    const writerB = createCollectingWriter<PlaceItem>(clockB);
    const timelineB = createTimeline({
      clock: clockB,
      writer: writerB,
      ms: 800,
      build: (engine) => {
        const el = engine.element(node, { x: 0, opacity: 1 });
        el.run(easeTo, { to: { x: 100 }, ms: 600 });
        engine.cross(engine.time(), 400, () => {
          el.remove(easeTo, { to: { opacity: 0 }, ms: 100 });
        });
      },
    });

    timelineA.seek(450);
    timelineB.seek(400);
    timelineB.seek(450);
    expect(writerA.poseAt(node, Number.POSITIVE_INFINITY)).toEqual(
      writerB.poseAt(node, Number.POSITIVE_INFINITY),
    );

    timelineA.seek(600);
    timelineB.seek(600);
    expect(writerA.detached).toHaveLength(1);
    expect(writerB.detached).toHaveLength(1);
    expect(writerA.detached[0]?.keep).toBe(true);
  });

  it("keeps same-named node numbering stable in poses() and cuts() after an earlier node is removed", () => {
    const n1: PlaceItem = { name: "item" };
    const n2: PlaceItem = { name: "item" };
    const clock = createManualClock(0);
    const writer = createCollectingWriter<PlaceItem>(clock);
    const timeline = createTimeline({
      clock,
      writer,
      ms: 800,
      build: (engine) => {
        const e1 = engine.element(n1, { x: 0 });
        const e2 = engine.element(n2, { x: 10 });
        e2.cut();
        e1.remove({ at: 400 });
      },
    });

    const entry = readRegisteredTimelines().at(-1);
    expect(Object.keys(entry?.poses() ?? {})).toEqual(["item#1", "item#2"]);
    expect(entry?.cuts()).toEqual(["item#2"]);

    timeline.seek(600);
    expect(Object.keys(entry?.poses() ?? {})).toEqual(["item#2"]);
    expect(entry?.cuts()).toEqual(["item#2"]);
  });

  it("dispose() detaches kept nodes for good, removes timeline registration, throws on play/seek, and does not dispose writer", () => {
    const a: PlaceItem = { name: "a" };
    const b: PlaceItem = { name: "b" };
    const parent: PlaceItem[] = [a, b];
    const pw = createPlaceWriter(parent);
    const clock = createManualClock(0);
    const beforeCount = readRegisteredTimelines().length;

    const timeline = createTimeline({
      clock,
      writer: pw.writer,
      ms: 800,
      build: (engine) => {
        engine.element(a, { x: 0 });
        const eb = engine.element(b, { x: 0 });
        eb.remove({ at: 400 });
      },
    });
    expect(readRegisteredTimelines().length).toBe(beforeCount + 1);

    timeline.seek(600);
    expect(parent[1]?.placeholder).toBe(true);

    timeline.dispose();
    timeline.dispose();
    expect(parent).toEqual([a]);
    expect(readRegisteredTimelines().length).toBe(beforeCount);
    expect(pw.wasDisposed()).toBe(false);
    expect(() => timeline.seek(100)).toThrow("gerak: timeline used after dispose");
    expect(() => timeline.play()).toThrow("gerak: timeline used after dispose");
    expect(() => timeline.pause()).not.toThrow();
  });

  it("restores a removed node in its place when a looping timeline wraps", () => {
    const a: PlaceItem = { name: "a" };
    const b: PlaceItem = { name: "b" };
    const c: PlaceItem = { name: "c" };
    const parent: PlaceItem[] = [a, b, c];
    const pw = createPlaceWriter(parent);
    const clock = createManualClock(0);

    const timeline = createTimeline({
      clock,
      writer: pw.writer,
      ms: 500,
      loop: true,
      build: (engine) => {
        engine.element(a, { x: 0 });
        const eb = engine.element(b, { x: 0 });
        engine.element(c, { x: 0 });
        eb.remove({ at: 300 });
      },
    });

    timeline.play();
    clock.to(400);
    expect(parent[1]?.placeholder).toBe(true);

    clock.to(600);
    expect(parent).toEqual([a, b, c]);
    timeline.dispose();
  });
});

describe("E91: engine.time() in a timeline's build is scene time", () => {
  it("reads 0 at the build and a scene time at a crossing, whatever the page clock reads", () => {
    const clock = createManualClock(50_000);
    const writer = createCollectingWriter<Node>(clock);
    const seen: number[] = [];
    const timeline = createTimeline({
      clock,
      writer,
      ms: MS,
      build: (engine) => {
        seen.push(engine.time().current);
        engine.element(LEADER, { x: 0 }).run(easeTo, { to: { x: 100 }, ms: 800 });
        engine.cross(engine.time(), 300, () => seen.push(engine.time().current));
      },
    });
    timeline.seek(TARGET);

    expect(seen[0]).toBe(0);
    expect(seen[1]).toBeGreaterThanOrEqual(300);
    expect(seen[1]).toBeLessThanOrEqual(TARGET);
    timeline.dispose();
  });
});
