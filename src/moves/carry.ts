import { identity, type Move } from "../core/index.ts";
import { rubberBand, unband, type Band } from "./math/band.ts";
import { checkFinite } from "./check.ts";
import { memo } from "./memo.ts";

export interface CarryParams {
  /** The key the value moves. */
  readonly prop: string;
  /** Where the key is while the value reads 0; default where it was when the run started. */
  readonly from?: number;
  /** Units of the key for each unit of the value; default 1. */
  readonly scale?: number;
  /** Edges it stretches past instead of stopping at. Default none. */
  readonly band?: Band;
}

const carried = memo((params: CarryParams) => {
  const { scale = 1, from = 0 } = params;
  checkFinite("carry", { scale, from });
  return { scale };
});

/** Moves `prop` by the value it runs on, from where it was: the run of a drag, a wheel or a key press. Give it
 * `time: value`. */
export const carry: Move<CarryParams> = (n, start, params) => {
  const { prop, band } = params;
  const { scale } = carried(params);
  const from = params.from ?? start.pose[prop] ?? identity(prop);
  if (band === undefined) return { [prop]: from + n * scale };
  // Counted from where it shows, so one picked up beyond what the band gives does not jump into it.
  const pulled = unband(from, band);
  return { [prop]: from + rubberBand(pulled + n * scale, band) - rubberBand(pulled, band) };
};
