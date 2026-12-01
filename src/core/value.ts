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
