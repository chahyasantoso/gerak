/** One step of one element between two neighbouring frames it is seen in. */
export interface JumpStep {
  /** How far it moved, in its own units. */
  readonly size: number;
  /** The time between the two frames, in 1/60 s, at least 1. */
  readonly frameLength: number;
  /** The most it may move in this step before it can be a jump. */
  readonly allowed: number;
}

/** The indices of the jumps in one unbroken run of steps: over `allowed`, and over 3 times the neighbouring steps
 * both in size (motion paced by frames) and in size per 1/60 s (motion paced by time). */
export function jumpsIn(steps: readonly JumpStep[]): number[] {
  const found: number[] = [];
  steps.forEach((step, k) => {
    const before = steps[k - 1];
    const after = steps[k + 1];
    const nearSize = Math.max(before?.size ?? 0, after?.size ?? 0);
    const nearSpeed = Math.max(
      before === undefined ? 0 : before.size / before.frameLength,
      after === undefined ? 0 : after.size / after.frameLength,
    );
    if (
      step.size > step.allowed &&
      step.size > 3 * nearSize &&
      step.size / step.frameLength > 3 * nearSpeed
    )
      found.push(k);
  });
  return found;
}
