import type { Clock, Pose, Writer } from "../core/index.ts";

/** The browser clock: `now` is `performance.now()` and a scheduled tick runs at the next animation frame. */
export function createFrameClock(): Clock {
  return {
    now: () => performance.now(),
    schedule: (tick) => {
      requestAnimationFrame(() => tick());
    },
  };
}

/** A writer for DOM elements. It puts nothing on the node and detaches nothing. */
export function createDomWriter(): Writer<HTMLElement> {
  return {
    write: (node: HTMLElement, pose: Pose) => {
      void node;
      void pose;
    },
    detach: (node: HTMLElement) => {
      void node;
    },
  };
}
