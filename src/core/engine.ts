import type { Element, Engine, EngineOptions, Move, Pose, Run, Value } from "./types.ts";

/** Accepts every call and moves nothing: it writes no pose and schedules no tick. */
export function createEngine<N>(options: EngineOptions<N>): Engine<N> {
  void options;
  return {
    element: (node: N, rest: Pose): Element<N> => {
      void rest;
      return {
        node,
        lane: () => {},
        release: () => {},
        run: <P>(move: Move<P>, params: P): Run<P> => {
          void move;
          void params;
          return { change: () => {}, stop: () => {} };
        },
        remove: () => {},
      };
    },
    value: (initial: number): Value => ({ current: initial, set: () => {} }),
    onCall: () => () => {},
  };
}
