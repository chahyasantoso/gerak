import {
  createEngine,
  type Call,
  type Element,
  type Engine,
  type Group,
  type LaneOptions,
  type ManualClock,
  type PausableTime,
  type ReleaseOptions,
  type Run,
  type RunOptions,
  type Signal,
  type Value,
  type Writer,
} from "../core/index.ts";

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

/** A recording that names an element, run or value no earlier call made. */
export class ReplayError extends Error {}

function known<T>(map: ReadonlyMap<number, T>, id: number, what: string): T {
  const found = map.get(id);
  if (found === undefined) throw new ReplayError(`replay: no ${what} ${id} was recorded before it`);
  return found;
}

/** Makes the recorded calls on a fresh engine: a frame at each of `times`, each call at its own time
 * without one, and at a time with both, the frame first. A call that threw when recorded is skipped. */
export function replay<N>(calls: readonly Call<N>[], options: ReplayOptions<N>): void {
  const engine = createEngine({ clock: options.clock, writer: options.writer });
  const elements = new Map<number, Element<N>>();
  const runs = new Map<number, Run<unknown>>();
  const values = new Map<number, Value>();
  const signals = new Map<number, Signal>();
  const groups = new Map<number, Group<N>>();
  const pausables = new Map<number, PausableTime>();

  const apply = (call: Call<N>): void => {
    switch (call.kind) {
      case "element":
        elements.set(call.element, engine.element(call.node, call.rest));
        break;
      case "lane": {
        const lane: { -readonly [K in keyof LaneOptions]: LaneOptions[K] } = { mode: call.mode };
        if (call.order !== undefined) lane.order = call.order;
        if (call.weight !== undefined)
          switch (call.weight.kind) {
            case "fixed":
              lane.weight = call.weight.n;
              break;
            case "value":
              lane.weight = known(signals, call.weight.value, "value");
              break;
          }
        known(elements, call.element, "element").lane(call.name, lane);
        break;
      }
      case "release": {
        const releaseOptions: { -readonly [K in keyof ReleaseOptions]: ReleaseOptions[K] } = {
          ms: call.ms,
        };
        if (call.at !== undefined) releaseOptions.at = call.at;
        if (call.ease !== undefined) releaseOptions.ease = call.ease;
        known(elements, call.element, "element").release(call.name, releaseOptions);
        break;
      }
      case "run": {
        const element = known(elements, call.element, "element");
        const runOptions: { -readonly [K in keyof RunOptions]: RunOptions[K] } = {
          lane: call.lane,
        };
        if (call.at !== undefined) runOptions.at = call.at;
        if (call.reduced !== undefined) runOptions.reduced = call.reduced;
        if (call.value !== undefined) runOptions.time = known(signals, call.value, "value");
        runs.set(
          call.run,
          call.bound((move, params) => element.run(move, params, runOptions)),
        );
        break;
      }
      case "change":
        known(runs, call.run, "run").change(call.params);
        break;
      case "stop":
        known(runs, call.run, "run").stop();
        break;
      case "stopLane":
        known(elements, call.element, "element").stop({ lane: call.lane });
        break;
      case "cut":
        known(elements, call.element, "element").cut();
        break;
      case "remove": {
        const element = known(elements, call.element, "element");
        if (call.now) {
          element.remove({ now: true });
          break;
        }
        const removeOptions = call.at === undefined ? undefined : { at: call.at };
        if (call.exit === undefined) element.remove(removeOptions);
        else call.exit((move, params) => element.remove(move, params, removeOptions));
        break;
      }
      case "value": {
        const created = engine.value(call.initial);
        values.set(call.value, created);
        signals.set(call.value, created);
        break;
      }
      case "smooth":
        signals.set(
          call.value,
          engine.smooth(known(values, call.source, "value"), {
            stiffness: call.stiffness,
            damping: call.damping,
          }),
        );
        break;
      case "set":
        known(values, call.value, "value").set(call.n, call.jump ? { jump: true } : undefined);
        break;
      case "pausableTime": {
        const created = engine.pausableTime({ running: call.running });
        pausables.set(call.value, created);
        signals.set(call.value, created);
        break;
      }
      case "reduceMotion":
        engine.reduceMotion(call.on);
        break;
      case "group":
        groups.set(call.group, engine.group());
        break;
      case "join":
        known(groups, call.group, "group").join(known(elements, call.element, "element"));
        break;
      case "leave":
        known(groups, call.group, "group").leave(known(elements, call.element, "element"));
        break;
      case "pause":
        known(pausables, call.value, "pausable time").pause();
        break;
      case "resume":
        known(pausables, call.value, "pausable time").resume();
        break;
    }
  };

  const frames = new Set(options.times);
  const times = [...new Set([...options.times, ...calls.map((call) => call.time)])].sort(
    (a, b) => a - b,
  );
  let next = 0;
  for (const time of times) {
    if (frames.has(time)) {
      if (time > options.clock.now()) options.clock.to(time);
    } else if (time > options.clock.now()) options.clock.set(time);
    while (next < calls.length) {
      const call = calls[next];
      if (call === undefined || call.time > time) break;
      try {
        apply(call);
      } catch (error) {
        // The engine threw for this call when it was recorded too, and changed nothing.
        if (error instanceof ReplayError) throw error;
      }
      next += 1;
    }
  }
}
