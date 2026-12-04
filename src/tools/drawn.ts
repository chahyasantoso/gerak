import { findingOf, type Finding, type Pass } from "./finding.ts";
import type { Drawn, Frame } from "./page.ts";

function differsFinding(key: string, entry: Drawn, frame: Frame, pass: Pass): Finding {
  return findingOf(
    "drawnDiffers",
    pass,
    key,
    entry,
    frame.t,
    frame.scrollY ?? 0,
    entry.differs ?? "",
  );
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
