/** The time between two frames in a row that the engine both drew. */
export interface FrameGap {
  /** The part of the page it was seen in. */
  readonly part: string;
  /** When the later frame began, on `performance.now()`. */
  readonly at: number;
  readonly gap: number;
  /** ms the engine and the page's writers took in the earlier frame. */
  readonly script: number;
}

/** A frame that kept the browser busy for long, and the script that took the most of it. */
export interface LongFrame {
  readonly from: number;
  readonly to: number;
  readonly cause: string;
}

/** How the frames of one part of the page came. */
export interface PartReport {
  readonly part: string;
  /** The gaps measured, each between two frames in a row that the engine drew. */
  readonly frames: number;
  /** The share of them, from 0 to 1, that took over 1.5 times the usual. */
  readonly late: number;
  readonly median: number;
  readonly worst: number;
  /** ms the engine and the writers took in a frame, on average. */
  readonly script: number;
}

export interface SlowFrame extends FrameGap {
  /** The script that took the longest in it, where the browser tells (Chromium does). */
  readonly cause?: string;
}

export interface FrameReport {
  /** The screen's own time between two frames, in ms. */
  readonly usual: number;
  /** The parts, in the order they were first seen. */
  readonly parts: readonly PartReport[];
  /** The late frames, the slowest first; at most ten. */
  readonly slowest: readonly SlowFrame[];
}

const LATE = 1.5;
const MOST_SLOW = 10;

/** The number that `share` of `sorted` lies below; 0 when it is empty. */
function quantile(sorted: readonly number[], share: number): number {
  return sorted[Math.floor((sorted.length - 1) * share)] ?? 0;
}

function causeOf(frame: FrameGap, long: readonly LongFrame[]): string | undefined {
  const from = frame.at - frame.gap;
  return long.find((one) => one.from < frame.at && one.to > from)?.cause;
}

/** Sums the gaps up. A quick frame may come right after a late one, so the usual gap is a low one, not the lowest. */
export function reportFrames(
  gaps: readonly FrameGap[],
  long: readonly LongFrame[] = [],
): FrameReport {
  const ascending = (of: readonly FrameGap[]): number[] =>
    of.map(({ gap }) => gap).sort((a, b) => a - b);
  const usual = quantile(ascending(gaps), 0.1);
  const isLate = ({ gap }: FrameGap): boolean => gap > usual * LATE;
  const parts = new Map<string, FrameGap[]>();
  for (const gap of gaps) {
    const of = parts.get(gap.part);
    if (of === undefined) parts.set(gap.part, [gap]);
    else of.push(gap);
  }
  return {
    usual,
    parts: [...parts].map(([part, of]) => {
      const sorted = ascending(of);
      return {
        part,
        frames: of.length,
        late: of.filter(isLate).length / of.length,
        median: quantile(sorted, 0.5),
        worst: quantile(sorted, 1),
        script: of.reduce((sum, { script }) => sum + script, 0) / of.length,
      };
    }),
    slowest: gaps
      .filter(isLate)
      .sort((a, b) => b.gap - a.gap)
      .slice(0, MOST_SLOW)
      .map((frame) => {
        const cause = causeOf(frame, long);
        return cause === undefined ? frame : { ...frame, cause };
      }),
  };
}

/** The report as lines of text: one for the screen, one for each part, and one for each of the slowest frames. */
export function frameLines({ usual, parts, slowest }: FrameReport): string[] {
  if (parts.length === 0) return ["No frame seen yet: move something"];
  const ms = (n: number): string => `${n.toFixed(1)} ms`;
  const wide = Math.max(...parts.map(({ part }) => part.length));
  return [
    `Screen: ${Math.round(1000 / usual)} frames a second (${ms(usual)})`,
    ...parts.map(
      ({ part, frames, late, worst, script }) =>
        `${part.padEnd(wide)}  ${Math.round(late * 100)}% of ${frames} late, worst ${ms(worst)}, script ${ms(script)}`,
    ),
    ...slowest
      .slice(0, 3)
      .map(
        ({ part, gap, script, cause }) =>
          `slow: ${ms(gap)} in ${part}, script ${ms(script)}${cause === undefined ? "" : `, ${cause}`}`,
      ),
  ];
}
