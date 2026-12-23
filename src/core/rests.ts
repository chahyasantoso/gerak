import type { Move } from "./types.ts";

const RESTS = Symbol.for("gerak.rests");

/** Marks `move` as one whose pose, from `after(params)` ms on, changes only with the elements it reads. */
export function restsAfter<P>(move: Move<P>, after: (params: P) => number): void {
  Object.defineProperty(move, RESTS, { value: after });
}

/** The run time from which a run of `move` with `params` changes only with what it reads, or `undefined`. */
export function restsFrom(move: unknown, params: unknown): number | undefined {
  if (typeof move !== "function") return undefined;
  const after: unknown = Reflect.get(move, RESTS);
  if (typeof after !== "function") return undefined;
  const from: unknown = Reflect.apply(after, undefined, [params]);
  return typeof from === "number" ? from : undefined;
}
