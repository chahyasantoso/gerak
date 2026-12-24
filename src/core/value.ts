import { spring, springLanding, type SpringOptions } from "../moves/math/spring.ts";

const SPEED_WINDOW = 100;

let sampleAt: number | undefined;

export interface SmoothSegment {
  readonly at: number;
  readonly offset: number;
  readonly speed: number;
  readonly to: number;
  readonly lands: number;
}

/** A number the app sets, kept as the times it was set at so a past time reads the number it had. */
export interface SetValueState {
  readonly kind: "set";
  readonly id: number;
  history: { readonly at: number; readonly n: number; readonly jump: boolean }[];
  readonly smoothed: SmoothValueState[];
}

/** A read-only number that springs after its source value's sets. */
export interface SmoothValueState {
  readonly kind: "smooth";
  readonly id: number;
  readonly source: SetValueState;
  readonly options: SpringOptions;
  segments: SmoothSegment[];
}

/** A time the app pauses and resumes, kept as what it read at each pause and resume so a past time reads right. */
export interface PausableTimeState {
  readonly kind: "pausable";
  readonly id: number;
  history: { readonly at: number; readonly n: number; readonly running: boolean }[];
}

export type ValueState = SetValueState | SmoothValueState | PausableTimeState;

export function createPausableState(id: number, at: number, running: boolean): PausableTimeState {
  return { kind: "pausable", id, history: [{ at, n: 0, running }] };
}

/** The ms the time has run by `time`, 0 before it was made, and whether it runs then. */
function pausableAt(value: PausableTimeState, time: number): { n: number; running: boolean } {
  for (let i = value.history.length - 1; i >= 0; i -= 1) {
    const entry = value.history[i];
    if (entry !== undefined && entry.at <= time)
      return { n: entry.running ? entry.n + time - entry.at : entry.n, running: entry.running };
  }
  return { n: value.history[0]?.n ?? 0, running: false };
}

/** Pauses or resumes the time at `at`, forgetting what only times before `keepFrom` read. */
export function setRunning(
  value: PausableTimeState,
  at: number,
  running: boolean,
  keepFrom: number,
): void {
  const { n } = pausableAt(value, at);
  const entries = value.history.filter((entry) => entry.at < at);
  entries.push({ at, n, running });
  const first = entries.findLastIndex((entry) => entry.at <= keepFrom);
  value.history = first > 0 ? entries.slice(first) : entries;
}

export function createValueState(id: number, initial: number): SetValueState {
  return {
    kind: "set",
    id,
    history: [{ at: Number.NEGATIVE_INFINITY, n: initial, jump: false }],
    smoothed: [],
  };
}

export function createSmoothState(
  id: number,
  source: SetValueState,
  at: number,
  options: SpringOptions,
): SmoothValueState {
  const initial = valueAt(source, at);
  const state: SmoothValueState = {
    kind: "smooth",
    id,
    source,
    options,
    segments: [
      {
        at: Number.NEGATIVE_INFINITY,
        offset: 0,
        speed: 0,
        to: initial,
        lands: Number.NEGATIVE_INFINITY,
      },
    ],
  };
  source.smoothed.push(state);
  return state;
}

function smoothSegmentAt(value: SmoothValueState, time: number): SmoothSegment {
  for (let i = value.segments.length - 1; i >= 0; i -= 1) {
    const entry = value.segments[i];
    if (entry !== undefined && entry.at <= time) return entry;
  }
  const first = value.segments[0];
  if (first !== undefined) return first;
  return {
    at: Number.NEGATIVE_INFINITY,
    offset: 0,
    speed: 0,
    to: 0,
    lands: Number.NEGATIVE_INFINITY,
  };
}

function smoothStateAt(
  value: SmoothValueState,
  time: number,
): { readonly n: number; readonly speed: number } {
  const segment = smoothSegmentAt(value, time);
  if (time >= segment.lands) return { n: segment.to, speed: 0 };
  const state = spring(segment.offset, segment.speed, (time - segment.at) / 1000, value.options);
  return { n: segment.to + state.offset, speed: state.speed };
}

/** The number the value had at `time`. */
export function valueAt(value: ValueState, time: number): number {
  switch (value.kind) {
    case "set": {
      for (let i = value.history.length - 1; i >= 0; i -= 1) {
        const entry = value.history[i];
        if (entry !== undefined && entry.at <= time) return entry.n;
      }
      return value.history[0]?.n ?? 0;
    }
    case "smooth":
      return smoothStateAt(value, time).n;
    case "pausable":
      return pausableAt(value, time).n;
  }
}

/** Rate of change in units per second at `time`. */
export function speedAt(value: ValueState, time: number): number {
  switch (value.kind) {
    case "set": {
      let latestIndex = -1;
      for (let i = value.history.length - 1; i >= 0; i -= 1) {
        const entry = value.history[i];
        if (entry !== undefined && Number.isFinite(entry.at) && entry.at <= time) {
          latestIndex = i;
          break;
        }
      }
      if (latestIndex < 0) return 0;
      const latest = value.history[latestIndex];
      if (latest === undefined || latest.jump || time - latest.at > SPEED_WINDOW) return 0;
      let start = 0;
      for (let i = latestIndex - 1; i >= 0; i -= 1) {
        if (value.history[i]?.jump) {
          start = i;
          break;
        }
      }
      const from = latest.at - SPEED_WINDOW;
      for (let i = start; i < latestIndex; i += 1) {
        const entry = value.history[i];
        if (
          entry !== undefined &&
          Number.isFinite(entry.at) &&
          entry.at >= from &&
          entry.at < latest.at
        )
          return ((latest.n - entry.n) / (latest.at - entry.at)) * 1000;
      }
      return 0;
    }
    case "smooth":
      return smoothStateAt(value, time).speed;
    case "pausable":
      return pausableAt(value, time).running ? 1000 : 0;
  }
}

/** Whether the value changes by itself at `time`: a smoothed one not yet landed, or a time that runs. */
export function settling(value: ValueState, time: number): boolean {
  switch (value.kind) {
    case "set":
      return false;
    case "smooth":
      return time < smoothSegmentAt(value, time).lands;
    case "pausable":
      return pausableAt(value, time).running;
  }
}

/** Runs `work` with the start-sample time set to `at`, restoring the outer one afterwards. */
export function withSample<T>(at: number | undefined, work: () => T): T {
  const previous = sampleAt;
  sampleAt = at;
  try {
    return work();
  } finally {
    sampleAt = previous;
  }
}

/** Whether a segment's start is being learned, when reads one ms before it are linearised. */
export function sampling(): boolean {
  return sampleAt !== undefined;
}

/** Reads the value at `time`, or the linearised sample at `at - 1` while learning a segment's start. */
export function readValue(value: ValueState, time: number): number {
  if (sampleAt !== undefined && time === sampleAt - 1)
    return valueAt(value, sampleAt) - speedAt(value, sampleAt) / 1000;
  return valueAt(value, time);
}

/** The time an `ended` check on a value run compares against `endedAt`. */
export function sampleTime(time: number): number {
  return sampleAt !== undefined && time === sampleAt - 1 ? sampleAt : time;
}

function setSmooth(
  value: SmoothValueState,
  at: number,
  to: number,
  keepFrom: number,
  land: boolean,
): void {
  const last = value.segments.at(-1);
  if (last !== undefined && last.at === at) value.segments.pop();
  if (land) {
    value.segments.push({ at, offset: 0, speed: 0, to, lands: at });
  } else {
    const current = smoothStateAt(value, at);
    const offset = current.n - to;
    const speed = current.speed;
    const lands = at + springLanding(offset, speed, value.options);
    value.segments.push({ at, offset, speed, to, lands });
  }
  let first = 0;
  for (let i = 0; i < value.segments.length; i += 1) {
    const entry = value.segments[i];
    if (entry !== undefined && entry.at < keepFrom) first = i;
  }
  if (first > 0) value.segments = value.segments.slice(first);
}

/** Sets the value at `at` and updates its smoothed values, forgetting history before `keepFrom`. With `land` the
 * smoothed ones are there at once. */
export function setValue(
  value: SetValueState,
  at: number,
  n: number,
  keepFrom: number,
  jump = false,
  land = jump,
): void {
  const last = value.history.at(-1);
  if (last !== undefined && last.at === at) value.history.pop();
  value.history.push({ at, n, jump });
  let first = 0;
  for (let i = 0; i < value.history.length; i += 1) {
    const entry = value.history[i];
    if (entry !== undefined && entry.at < keepFrom) {
      if (entry.jump && entry.at >= at - SPEED_WINDOW) break;
      first = i;
    }
  }
  if (first > 0) value.history = value.history.slice(first);
  for (const child of value.smoothed) setSmooth(child, at, n, keepFrom, land);
}
