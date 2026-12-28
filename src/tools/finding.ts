export type Pass = "slow" | "overlapping" | "real";

export interface Finding {
  readonly kind: "jump" | "drawnDiffers" | "heldOverText" | "travels";
  readonly pass: Pass;
  readonly node: string;
  /** The node's drawn box, top-left and size, in viewport CSS px. */
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /** ms on the pass's clock, rounded to whole ms. */
  readonly at: number;
  /** The page's scroll then, rounded to whole px. */
  readonly scrollY: number;
  readonly detail: string;
}

/** A drawn box by its centre and size, as readers give it. */
export interface Centred {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Whether `value` is a non-null, non-array object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Rounds to `step`, dropping float noise and `-0`. */
export function rounded(value: number, step: number): number {
  const result = Math.round(value / step) * step;
  const fixed = Number(result.toFixed(2));
  return Object.is(fixed, -0) ? 0 : fixed;
}

/** A length for a finding's words, to 0.1 px. */
export function formatPx(px: number): string {
  return `${rounded(px, 0.1)} px`;
}

/** The one place a finding is built: a centred box becomes top-left, box to 0.1 px, time and scroll whole. */
export function findingOf(
  kind: Finding["kind"],
  pass: Pass,
  node: string,
  centred: Centred,
  at: number,
  scrollY: number,
  detail: string,
): Finding {
  return {
    kind,
    pass,
    node,
    box: {
      x: rounded(centred.x - centred.width / 2, 0.1),
      y: rounded(centred.y - centred.height / 2, 0.1),
      width: rounded(centred.width, 0.1),
      height: rounded(centred.height, 0.1),
    },
    at: rounded(at, 1),
    scrollY: rounded(scrollY, 1),
    detail,
  };
}
