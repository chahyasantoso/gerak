import type { Clock, Pose, Writer } from "./types.ts";

export interface Written<N> {
  readonly time: number;
  readonly node: N;
  readonly pose: Pose;
}

export interface Detached<N> {
  readonly time: number;
  readonly node: N;
  readonly keep: boolean;
}

export interface Cut<N> {
  readonly time: number;
  readonly node: N;
}

export interface CollectingWriter<N> extends Writer<N> {
  readonly writes: readonly Written<N>[];
  readonly cuts: readonly Cut<N>[];
  readonly detached: readonly Detached<N>[];
  readonly flushes: readonly number[];
  /** The latest pose written for `node` at or before `time`, or undefined when none was. */
  poseAt(node: N, time: number): Pose | undefined;
}

/** A writer that stores a copy of every pose with the clock time it was written at. */
export function createCollectingWriter<N>(clock: Pick<Clock, "now">): CollectingWriter<N> {
  const writes: Written<N>[] = [];
  const cuts: Cut<N>[] = [];
  const detached: Detached<N>[] = [];
  const flushes: number[] = [];
  return {
    writes,
    cuts,
    detached,
    flushes,
    write: (node, pose) => {
      writes.push({ time: clock.now(), node, pose: { ...pose } });
    },
    cut: (node) => {
      cuts.push({ time: clock.now(), node });
    },
    detach: (node, options) => {
      detached.push({ time: clock.now(), node, keep: options?.keep === true });
    },
    flush: () => {
      flushes.push(clock.now());
    },
    poseAt: (node, time) => {
      for (let i = writes.length - 1; i >= 0; i -= 1) {
        const written = writes[i];
        if (written !== undefined && written.node === node && written.time <= time)
          return written.pose;
      }
      return undefined;
    },
  };
}
