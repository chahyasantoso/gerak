/** `value` in `[min, max]`; `NaN` propagates. */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** The number `share` of the way from `from` to `to`. */
export function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

/** `t` wrapped into `[0, ms)`, so `0` and `k * ms` give the same bits. */
export function wrap(t: number, ms: number): number {
  return ((t % ms) + ms) % ms;
}

/** Repeatable random numbers from 0 up to 1 for a seed, so a scattered scene is the same each run; use
 * it, never `Math.random()`. */
export function seeded(seed: number): () => number {
  let state = Math.floor(seed) | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
