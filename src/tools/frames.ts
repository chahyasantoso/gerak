import { rounded } from "./finding.ts";
import type { Frame } from "./page.ts";

/** The frame cost of one span of the scroll, in ms rounded to 0.1. */
export interface SpanCost {
  readonly span: string;
  readonly frames: number;
  readonly medianMs: number;
  readonly p95Ms: number;
  /** Frames longer than 1000/30 ms. */
  readonly over33: number;
}

/** An element's span: its page box top and bottom in CSS px, absent when its selector matched nothing. */
export interface SpanBox {
  readonly span: string;
  readonly box?: { readonly top: number; readonly bottom: number };
}

/** The value at fraction `q` of `sorted`, by nearest rank; the median averages the two middles. */
function rank(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)] ?? 0;
}

export function median(sorted: readonly number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const high = sorted[Math.floor(n / 2)] ?? 0;
  return n % 2 === 1 ? high : ((sorted[n / 2 - 1] ?? 0) + high) / 2;
}

function cost(span: string, gaps: readonly number[]): SpanCost {
  const sorted = [...gaps].sort((a, b) => a - b);
  return {
    span,
    frames: sorted.length,
    medianMs: rounded(median(sorted), 0.1),
    p95Ms: rounded(rank(sorted, 0.95), 0.1),
    over33: sorted.filter((gap) => gap > 1000 / 30).length,
  };
}

/** The tenth of the scroll range a read lies in, 0 to 9; the last tenth holds 100%. */
export function tenthOf(scrollY: number, range: number): number {
  if (range <= 0) return 0;
  return Math.min(9, Math.max(0, Math.floor((scrollY / range) * 10)));
}

/** Frame time per span: each gap between consecutive reads belongs to the later read's span; by
 * tenths of the scroll range, or, given `boxes`, the first element box holding the viewport's middle. */
export function spanCosts(frames: readonly Frame[], boxes?: readonly SpanBox[]): SpanCost[] {
  const labels =
    boxes === undefined
      ? Array.from({ length: 10 }, (_, i) => `${i * 10}-${i * 10 + 10}%`)
      : boxes.map((entry) => entry.span);
  const gaps: number[][] = labels.map(() => []);
  for (let i = 1; i < frames.length; i += 1) {
    const before = frames[i - 1];
    const frame = frames[i];
    if (before === undefined || frame === undefined) continue;
    const index =
      boxes === undefined
        ? tenthOf(frame.scrollY ?? 0, frame.scrollRange ?? 0)
        : boxes.findIndex(
            ({ box }) =>
              box !== undefined &&
              frame.middle !== undefined &&
              frame.middle >= box.top &&
              frame.middle < box.bottom,
          );
    gaps[index]?.push(frame.t - before.t);
  }
  return labels.map((label, i) => cost(label, gaps[i] ?? []));
}
