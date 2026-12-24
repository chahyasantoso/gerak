import { findingOf, formatPx, type Finding, type Pass } from "./finding.ts";
import type { Drawn, Frame } from "./page.ts";

/** px a centre may drift between two frames and still count as not moving. */
const STILL = 0.5;

function moved(before: Drawn, after: Drawn): number {
  return Math.hypot(after.x - before.x, after.y - before.y);
}

/** What still travels by itself for a visitor who asked for less motion: one finding a node. A frame drawn while the
 * script scrolls or drags is the visitor's, and one in which the engine marked a cut is a step, not a motion. */
export function travellingIn(frames: readonly Frame[], pass: Pass): Finding[] {
  const found = new Map<string, { frames: number; px: number; first: Frame; drawn: Drawn }>();
  for (let i = 1; i < frames.length; i += 1) {
    const before = frames[i - 1];
    const frame = frames[i];
    if (before === undefined || frame === undefined || frame.driven === true) continue;
    for (const [name, drawn] of Object.entries(frame.drawn ?? {})) {
      const last = before.drawn?.[name];
      if (last === undefined || last.hidden || drawn.hidden || last.cuts !== drawn.cuts) continue;
      const px = moved(last, drawn);
      if (px <= STILL) continue;
      const known = found.get(name);
      if (known === undefined) found.set(name, { frames: 1, px, first: frame, drawn });
      else {
        known.frames += 1;
        known.px += px;
      }
    }
  }
  return [...found].map(([name, { frames: count, px, first, drawn }]) =>
    findingOf(
      "travels",
      pass,
      name,
      drawn,
      first.t,
      first.scrollY ?? 0,
      `still moves by itself with reduced motion: ${formatPx(px)} over ${count} ${count === 1 ? "frame" : "frames"}`,
    ),
  );
}
