/** Throws unless `ms` is a finite number above 0. */
export function checkMs(name: string, ms: number): void {
  if (!(ms > 0 && Number.isFinite(ms)))
    throw new RangeError(`${name}: ms must be a finite number above 0.`);
}

/** Throws unless every number given is finite, so a bad param fails loudly instead of drawing NaN. */
export function checkFinite(name: string, numbers: Readonly<Record<string, number>>): void {
  for (const [key, value] of Object.entries(numbers))
    if (!Number.isFinite(value)) throw new RangeError(`${name}: ${key} must be a finite number.`);
}
