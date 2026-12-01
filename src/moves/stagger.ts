/** Origin for `stagger`: a named edge/center or a numeric item index. */
export type StaggerFrom = "start" | "end" | "center" | number;

/** Options for `stagger`. */
export interface StaggerOptions {
  /** Offset per step from the origin; finite and at least 0. */
  readonly each: number;
  /** Origin index or keyword (`"start"`, `"end"`, `"center"`); default `"start"`. */
  readonly from?: StaggerFrom;
}

/** Returns `each` times item `i`'s distance from `from` among `count` items. */
export function stagger(i: number, count: number, options: StaggerOptions): number {
  if (!Number.isInteger(count) || count < 1)
    throw new RangeError("stagger: count must be a whole number of at least 1.");
  if (!Number.isInteger(i) || i < 0 || i >= count)
    throw new RangeError(`stagger: i must be a whole number from 0 to ${count - 1}.`);
  const { each, from = "start" } = options;
  if (!Number.isFinite(each) || each < 0)
    throw new RangeError("stagger: each must be a finite number at least 0.");

  let distance: number;
  if (typeof from === "number") {
    if (!Number.isFinite(from)) throw new RangeError("stagger: from must be a finite number.");
    distance = Math.abs(i - from);
  } else {
    switch (from) {
      case "start":
        distance = i;
        break;
      case "end":
        distance = count - 1 - i;
        break;
      case "center": {
        const low = Math.floor((count - 1) / 2);
        const high = Math.ceil((count - 1) / 2);
        distance = i < low ? low - i : i > high ? i - high : 0;
        break;
      }
    }
  }
  return each * distance;
}
