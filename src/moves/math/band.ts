/** An edge a number can be pulled past, and how far it gives at most. */
export interface Band {
  readonly min?: number;
  readonly max?: number;
  /** The farthest it can be pulled past an edge, in the number's units; above 0. */
  readonly give: number;
}

/** The first px past an edge move this share of the pull. */
const PULL = 0.55;

function checkBand(band: Band): void {
  if (!(band.give > 0 && Number.isFinite(band.give)))
    throw new RangeError("rubberBand: give must be a finite number above 0.");
}

/** The edge `n` is past, or undefined inside. */
function passed(n: number, { min, max }: Band): number | undefined {
  if (min !== undefined && n < min) return min;
  if (max !== undefined && n > max) return max;
  return undefined;
}

/** `value`, held back past `band`'s `min` and `max`: the further it is pulled, the less it follows, and it never
 * gets more than `give` past the edge. */
export function rubberBand(value: number, band: Band): number {
  checkBand(band);
  const edge = passed(value, band);
  if (edge === undefined) return value;
  const over = Math.abs(value - edge);
  const shown = band.give * (1 - 1 / ((over * PULL) / band.give + 1));
  return edge + Math.sign(value - edge) * shown;
}

/** The value that `rubberBand` shows at `shown`, so a stretch can be caught and pulled on from there. */
export function unband(shown: number, band: Band): number {
  checkBand(band);
  const edge = passed(shown, band);
  if (edge === undefined) return shown;
  // At the very end of the stretch the pull is without bound, so it is read a hair before it.
  const over = Math.min(Math.abs(shown - edge), band.give * (1 - 1e-6));
  const pulled = ((1 / (1 - over / band.give) - 1) * band.give) / PULL;
  return edge + Math.sign(shown - edge) * pulled;
}
