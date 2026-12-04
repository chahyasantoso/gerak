import type { Finding, Pass } from "./commands.ts";
import type { Drawn, Frame } from "./page.ts";

/** Rounds to `step`, dropping float noise and `-0`. */
export function rounded(value: number, step: number): number {
  const result = Math.round(value / step) * step;
  const fixed = Number(result.toFixed(2));
  return Object.is(fixed, -0) ? 0 : fixed;
}

function differsFinding(key: string, entry: Drawn, frame: Frame, pass: Pass): Finding {
  return {
    kind: "drawnDiffers",
    pass,
    node: key,
    box: {
      x: rounded(entry.x - entry.width / 2, 0.1),
      y: rounded(entry.y - entry.height / 2, 0.1),
      width: rounded(entry.width, 0.1),
      height: rounded(entry.height, 0.1),
    },
    at: frame.t,
    scrollY: frame.scrollY ?? 0,
    detail: entry.differs ?? "",
  };
}

/** Each continuous run of reads in which a key's drawn state differs from its written pose: a run of
 * 2 or more reads is one finding at its first read, a single read is info. */
export function drawnDiffersIn(
  frames: readonly Frame[],
  pass: Pass,
): { readonly findings: Finding[]; readonly info: Finding[] } {
  const findings: Finding[] = [];
  const info: Finding[] = [];
  const open = new Map<string, { readonly first: Finding; length: number }>();
  const close = (key: string): void => {
    const run = open.get(key);
    if (run === undefined) return;
    (run.length >= 2 ? findings : info).push(run.first);
    open.delete(key);
  };
  for (const frame of frames) {
    const drawn = frame.drawn ?? {};
    for (const key of [...open.keys()]) if (drawn[key]?.differs === undefined) close(key);
    for (const [key, entry] of Object.entries(drawn)) {
      if (entry.differs === undefined) continue;
      const run = open.get(key);
      if (run === undefined)
        open.set(key, { first: differsFinding(key, entry, frame, pass), length: 1 });
      else run.length += 1;
    }
  }
  for (const key of [...open.keys()]) close(key);
  return { findings, info };
}
