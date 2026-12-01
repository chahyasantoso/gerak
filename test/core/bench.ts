import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Clock,
  type CollectingWriter,
  type Engine,
  type ManualClock,
  type Pose,
} from "../../src/core/index.ts";

export type Node = { readonly name: string };

export interface Bench {
  readonly clock: ManualClock;
  readonly writer: CollectingWriter<Node>;
  readonly engine: Engine<Node>;
}

export function bench(): Bench {
  const clock = createManualClock(0);
  const writer = createCollectingWriter<Node>(clock);
  return { clock, writer, engine: createEngine({ clock, writer }) };
}

/** A clock like a browser's: time moves without drawing, so a call can land between two frames. */
export interface LooseClock extends Clock {
  set(time: number): void;
  frame(): void;
}

export function createLooseClock(): LooseClock {
  let now = 0;
  let waiting: (() => void)[] = [];
  return {
    now: () => now,
    schedule: (tick) => {
      if (!waiting.includes(tick)) waiting.push(tick);
    },
    set: (time) => {
      now = time;
    },
    frame: () => {
      const ticks = waiting;
      waiting = [];
      for (const tick of ticks) tick();
    },
  };
}

export interface LooseBench {
  readonly clock: LooseClock;
  readonly writer: CollectingWriter<Node>;
  readonly engine: Engine<Node>;
}

export function looseBench(): LooseBench {
  const clock = createLooseClock();
  const writer = createCollectingWriter<Node>(clock);
  return { clock, writer, engine: createEngine({ clock, writer }) };
}

/** Draws a frame at each frame time and makes each call at its own time without drawing one. */
export function driveLoose(
  clock: LooseClock,
  frameTimes: readonly number[],
  script: ReadonlyMap<number, () => void>,
): void {
  const draws = new Set(frameTimes);
  const all = [...new Set([...frameTimes, ...script.keys()])].sort((a, b) => a - b);
  for (const time of all) {
    clock.set(time);
    if (draws.has(time)) clock.frame();
    script.get(time)?.();
  }
}

/** Each frame time of a steady rate up to `until`, computed from its index so none drifts. */
export function frames(hz: number, until: number): number[] {
  const times: number[] = [];
  for (let i = 0; (i * 1000) / hz <= until; i += 1) times.push((i * 1000) / hz);
  return times;
}

/** Every whole ms from `from` to `until`. */
export function everyMs(from: number, until: number): number[] {
  const times: number[] = [];
  for (let time = from; time <= until; time += 1) times.push(time);
  return times;
}

/** Moves the clock through the frame times and the script's times together, ascending; at each,
 * the tick runs first and then the script's calls for that time. */
export function drive(
  clock: ManualClock,
  times: readonly number[],
  script: ReadonlyMap<number, () => void> = new Map(),
): void {
  const all = [...new Set([...times, ...script.keys()])].sort((a, b) => a - b);
  for (const time of all) {
    if (time > clock.now()) clock.to(time);
    script.get(time)?.();
  }
}

/** The property as last written for the node at or before `time`, or its rest value if never. */
export function read(
  bench: Pick<Bench, "writer">,
  node: Node,
  name: string,
  time: number,
  rest: Pose,
): number {
  const pose = bench.writer.poseAt(node, time) ?? rest;
  const value = pose[name] ?? rest[name];
  if (value === undefined) throw new Error(`no ${name} on ${node.name} at ${time}`);
  return value;
}

/** The property at each time. */
export function track(
  bench: Pick<Bench, "writer">,
  node: Node,
  name: string,
  times: readonly number[],
  rest: Pose,
): number[] {
  return times.map((time) => read(bench, node, name, time, rest));
}

/** The largest change between neighbouring samples. */
export function largestStep(values: readonly number[]): number {
  let largest = 0;
  for (let i = 1; i < values.length; i += 1) {
    const before = values[i - 1];
    const after = values[i];
    if (before !== undefined && after !== undefined)
      largest = Math.max(largest, Math.abs(after - before));
  }
  return largest;
}

/** The largest change in step between neighbouring pairs of samples: a speed step, per sample. */
export function largestSpeedStep(values: readonly number[]): number {
  let largest = 0;
  for (let i = 2; i < values.length; i += 1) {
    const a = values[i - 2];
    const b = values[i - 1];
    const c = values[i];
    if (a !== undefined && b !== undefined && c !== undefined)
      largest = Math.max(largest, Math.abs(c - 2 * b + a));
  }
  return largest;
}

/** The spread of the values, for the checks that motion happened at all. */
export function travel(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.max(...values) - Math.min(...values);
}
