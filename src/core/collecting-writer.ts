import type { Clock, Pose, Writer } from "./types.ts";

export interface Written<N> {
  readonly time: number;
  readonly node: N;
  readonly pose: Pose;
}

export interface Detached<N> {
  readonly time: number;
  readonly node: N;
}

export interface CollectingWriter<N> extends Writer<N> {
  readonly writes: readonly Written<N>[];
  readonly detached: readonly Detached<N>[];
  /** The latest pose written for `node` at or before `time`, or undefined when none was. */
  poseAt(node: N, time: number): Pose | undefined;
}

/** A writer that stores a copy of every pose with the clock time it was written at. */
export function createCollectingWriter<N>(clock: Pick<Clock, "now">): CollectingWriter<N> {
  const writes: Written<N>[] = [];
  const detached: Detached<N>[] = [];
  return {
    writes,
    detached,
    write: (node, pose) => {
      writes.push({ time: clock.now(), node, pose: { ...pose } });
    },
    detach: (node) => {
      detached.push({ time: clock.now(), node });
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
