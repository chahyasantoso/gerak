import { clamp, wrap } from "../moves/math/numbers.ts";
import { createEngine } from "./engine.ts";
import { createManualClock, type ManualClock } from "./manual-clock.ts";
import { registerTimeline } from "./reader.ts";
import type { Clock, Engine, Pose, Writer } from "./types.ts";

/** Options for `createTimeline`: a page clock, writer, scene duration in ms, optional loop, and scene builder. */
export interface TimelineOptions<N> {
  readonly clock: Clock;
  readonly writer: Writer<N>;
  readonly ms: number;
  readonly loop?: boolean;
  readonly build: (engine: Engine<N>) => void;
}

/** A seekable, playable, loopable scene timeline built on a manual scene clock. */
export interface Timeline {
  readonly ms: number;
  readonly time: number;
  readonly playing: boolean;
  play(): void;
  pause(): void;
  seek(time: number): void;
  onTime(listener: (time: number) => void): () => void;
  /** Stops playback, takes every kept node out for good and removes the timeline from the page's list. */
  dispose(): void;
}

function nodeLabel(node: unknown): string {
  if (typeof node === "object" && node !== null) {
    const id: unknown = Reflect.get(node, "id");
    if (typeof id === "string" && id.length > 0) return id;
    const name: unknown = Reflect.get(node, "name");
    if (typeof name === "string" && name.length > 0) return name;
  }
  return "node";
}

function labelNodes<N>(nodes: Iterable<N>): Map<N, string> {
  const counts = new Map<string, number>();
  const labels = new Map<N, string>();
  for (const node of nodes) {
    const label = nodeLabel(node);
    const count = (counts.get(label) ?? 0) + 1;
    counts.set(label, count);
    labels.set(node, `${label}#${count}`);
  }
  return labels;
}

/** Plays, loops and seeks a scene built once per forward pass on a manual clock. */
export function createTimeline<N>(options: TimelineOptions<N>): Timeline {
  const { clock, writer, ms, build } = options;
  const loop = options.loop ?? false;
  if (!Number.isFinite(ms) || ms <= 0)
    throw new RangeError(`gerak: timeline ms must be finite and above 0, got ${ms}`);

  let sceneClock: ManualClock | undefined;
  let written = new Set<N>();
  let order: N[] = [];
  let seen = new Set<N>();
  let lastPoses = new Map<N, Pose>();
  let startCuts = new Set<N>();
  const kept = new Set<N>();
  let showDirty = false;
  let time = 0;
  let playing = false;
  let disposed = false;
  let scheduled = false;
  let anchorNow = 0;
  let anchorScene = 0;
  const listeners = new Set<(time: number) => void>();

  const notify = (): void => {
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) listener(time);
    }
  };

  const show = (target: number): void => {
    const rebuild = sceneClock === undefined || target < sceneClock.now();
    const previous = rebuild ? written : undefined;
    if (rebuild) {
      written = new Set<N>();
      order = [];
      seen = new Set<N>();
      lastPoses = new Map<N, Pose>();
      startCuts = new Set<N>();
    }
    showDirty = false;
    try {
      if (rebuild) {
        const nextClock = createManualClock(0);
        sceneClock = nextClock;
        const buildWriter: Writer<N> = {
          write: (node, pose) => {
            kept.delete(node);
            if (!seen.has(node)) {
              seen.add(node);
              order.push(node);
            }
            written.add(node);
            lastPoses.set(node, { ...pose });
            showDirty = true;
            writer.write(node, pose);
          },
          detach: (node) => {
            written.delete(node);
            lastPoses.delete(node);
            startCuts.delete(node);
            previous?.delete(node);
            kept.add(node);
            showDirty = true;
            writer.detach(node, { keep: true });
          },
          cut: (node) => {
            if (nextClock.now() === 0) startCuts.add(node);
            writer.cut?.(node);
          },
          flush: () => {
            showDirty = true;
          },
        };
        const engine = createEngine({ clock: nextClock, writer: buildWriter });
        build(engine);
      }
      sceneClock?.to(target);
    } finally {
      if (previous !== undefined) {
        for (const node of previous) {
          if (!written.has(node)) {
            kept.add(node);
            showDirty = true;
            writer.detach(node, { keep: true });
          }
        }
      }
      if (showDirty) {
        showDirty = false;
        writer.flush?.();
      }
      time = target;
    }
    notify();
  };

  const schedule = (): void => {
    if (scheduled) return;
    scheduled = true;
    clock.schedule(onTick);
  };

  const onTick = (): void => {
    scheduled = false;
    if (disposed || !playing) return;
    const raw = anchorScene + (clock.now() - anchorNow);
    if (!loop && raw >= ms) {
      playing = false;
      show(ms);
      return;
    }
    schedule();
    show(loop ? wrap(raw, ms) : raw);
  };

  const poses = (): Record<string, Pose> => {
    const labels = labelNodes(order);
    const out: Record<string, Pose> = {};
    for (const [node, pose] of lastPoses) {
      const key = labels.get(node);
      if (key !== undefined) out[key] = { ...pose };
    }
    return out;
  };

  const cuts = (): string[] => {
    const labels = labelNodes(order);
    const out: string[] = [];
    for (const node of lastPoses.keys()) {
      if (!startCuts.has(node)) continue;
      const key = labels.get(node);
      if (key !== undefined) out.push(key);
    }
    return out;
  };

  show(0);
  const unregister = registerTimeline({ ms, loop, poses, cuts });

  return {
    get ms() {
      return ms;
    },
    get time() {
      return time;
    },
    get playing() {
      return playing;
    },
    play: () => {
      if (disposed) throw new Error("gerak: timeline used after dispose");
      if (playing) return;
      if (!loop && time >= ms) show(0);
      playing = true;
      anchorNow = clock.now();
      anchorScene = time;
      schedule();
      notify();
    },
    pause: () => {
      if (disposed) return;
      playing = false;
      notify();
    },
    seek: (target: number) => {
      if (disposed) throw new Error("gerak: timeline used after dispose");
      if (!Number.isFinite(target))
        throw new RangeError(`gerak: timeline seek time must be finite, got ${target}`);
      const clamped = clamp(target, 0, ms);
      anchorNow = clock.now();
      anchorScene = clamped;
      show(clamped);
    },
    onTime: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      playing = false;
      const hadKept = kept.size > 0;
      for (const node of kept) writer.detach(node);
      kept.clear();
      if (hadKept) writer.flush?.();
      unregister();
      listeners.clear();
    },
  };
}
