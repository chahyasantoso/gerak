const SPEED_WINDOW = 100;

let sampleAt: number | undefined;

/** A number the app provides, kept as the times it was set at so a past time reads the number it had. */
export interface ValueState {
  readonly id: number;
  history: { readonly at: number; readonly n: number }[];
}

export function createValueState(id: number, initial: number): ValueState {
  return { id, history: [{ at: Number.NEGATIVE_INFINITY, n: initial }] };
}

/** The number the value had at `time`: the last one set at or before it. */
export function valueAt(value: ValueState, time: number): number {
  for (let i = value.history.length - 1; i >= 0; i -= 1) {
    const entry = value.history[i];
    if (entry !== undefined && entry.at <= time) return entry.n;
  }
  return value.history[0]?.n ?? 0;
}

/** Rate of change in units per second at `time`, from sets within 100 ms of the last set. */
export function speedAt(value: ValueState, time: number): number {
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
  if (latest === undefined || time - latest.at > SPEED_WINDOW) return 0;
  const from = latest.at - SPEED_WINDOW;
  for (let i = 0; i < latestIndex; i += 1) {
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

/** Sets the value at `at`, forgetting what no time at or after `keepFrom` can read. */
export function setValue(value: ValueState, at: number, n: number, keepFrom: number): void {
  const last = value.history.at(-1);
  if (last !== undefined && last.at === at) value.history.pop();
  value.history.push({ at, n });
  let first = 0;
  for (let i = 0; i < value.history.length; i += 1) {
    const entry = value.history[i];
    if (entry !== undefined && entry.at < keepFrom) first = i;
  }
  if (first > 0) value.history = value.history.slice(first);
}
