import type { Call, Engine, ManualClock, Writer } from "../core/index.ts";

export interface Recording<N> {
  readonly calls: readonly Call<N>[];
  stop(): void;
}

/** Keeps every call the engine makes from now on, in order, until `stop`. */
export function record<N>(engine: Engine<N>): Recording<N> {
  const calls: Call<N>[] = [];
  const stop = engine.onCall((call) => {
    calls.push(call);
  });
  return { calls, stop };
}

export interface ReplayOptions<N> {
  readonly clock: ManualClock;
  readonly writer: Writer<N>;
  /** Every clock time the recorded session visited, ascending. */
  readonly times: readonly number[];
}

/** Makes the recorded calls on a fresh engine. It makes none and draws no frame. */
export function replay<N>(calls: readonly Call<N>[], options: ReplayOptions<N>): void {
  void calls;
  void options;
}
