/** How long a glide takes to lose about two thirds of its speed, in ms. */
export const SLOWING = 325;
const REST = 1e-4;

/** How a glide slows, and the stops it may land on. */
export interface LandingOptions {
  /** ms in which it loses about two thirds of its speed; above 0. More goes further. Default 325. */
  readonly slowing?: number;
  /** Where it may land; the nearest to where the glide would end is taken. Default anywhere. */
  readonly stops?: readonly number[];
}

function checkSlowing(slowing: number): void {
  if (!(slowing > 0 && Number.isFinite(slowing)))
    throw new RangeError("glide: slowing must be a finite number above 0.");
}

/** The entry of `stops` nearest to `n`, the first of two as near; `n` itself when there is none. */
function nearest(stops: readonly number[], n: number): number {
  let best = n;
  let least = Infinity;
  for (const stop of stops) {
    const away = Math.abs(stop - n);
    if (away < least) [best, least] = [stop, away];
  }
  return best;
}

/** Where a glide from `from` at `speed` (units per second) comes to rest: the nearest of `stops`, when given. */
export function landing(from: number, speed: number, options: LandingOptions = {}): number {
  const slowing = options.slowing ?? SLOWING;
  checkSlowing(slowing);
  const end = from + (speed * slowing) / 1000;
  return options.stops === undefined ? end : nearest(options.stops, end);
}

/** Where a glide is `t` ms after it left `from` at `speed`, and how fast it still goes. */
export function glideAt(
  from: number,
  speed: number,
  t: number,
  slowing: number,
): { readonly at: number; readonly speed: number } {
  const left = Math.exp(-t / slowing);
  return { at: landing(from, speed * (1 - left), { slowing }), speed: speed * left };
}

/** ms until a glide has less than a ten-thousandth of its way left. */
export function glideLanding(slowing: number): number {
  checkSlowing(slowing);
  return slowing * Math.log(1 / REST);
}

/** ms until a glide from `from` at `speed` passes `edge`, or undefined when it stops before it. */
export function glideReaches(
  from: number,
  speed: number,
  edge: number,
  slowing: number,
): number | undefined {
  const share = (edge - from) / (landing(from, speed, { slowing }) - from);
  return share > 0 && share < 1 ? -slowing * Math.log(1 - share) : undefined;
}
