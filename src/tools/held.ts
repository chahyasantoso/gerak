import { findingOf, type Finding, type Pass } from "./finding.ts";
import { DEFAULTS, type Frame, type Script } from "./page.ts";

interface Run {
  readonly key: string;
  readonly text: string;
  readonly first: Frame;
  last: Frame;
  /** Scroll px covered over the run, summed read to read. */
  travel: number;
}

function heldFinding(run: Run, pass: Pass, scrollRange: number): Finding {
  const entry = run.first.drawn?.[run.key];
  const ms = Math.round(run.last.t - run.first.t);
  const share = scrollRange > 0 ? Math.round((run.travel / scrollRange) * 100) : 0;
  return findingOf(
    "heldOverText",
    pass,
    run.key,
    entry ?? { x: 0, y: 0, width: 0, height: 0 },
    run.first.t,
    run.first.scrollY ?? 0,
    `held over ${run.text} for ${ms} ms, ${share}% of the scroll`,
  );
}

/** Each continuous run of reads in which a key covers one text element: a run longer than `holdMs`
 * or scrolling more than `holdScroll` of the scroll range is one finding at its first read, else info. */
export function heldOverTextIn(
  frames: readonly Frame[],
  pass: Pass,
  script: Pick<Script, "holdMs" | "holdScroll">,
): { readonly findings: Finding[]; readonly info: Finding[] } {
  const holdMs = script.holdMs ?? DEFAULTS.holdMs;
  const holdScroll = script.holdScroll ?? DEFAULTS.holdScroll;
  const findings: Finding[] = [];
  const info: Finding[] = [];
  const open = new Map<string, Run>();
  const close = (id: string): void => {
    const run = open.get(id);
    if (run === undefined) return;
    open.delete(id);
    const range = Math.max(run.first.scrollRange ?? 0, run.last.scrollRange ?? 0);
    const ms = run.last.t - run.first.t;
    const held = ms > holdMs || (range > 0 && run.travel > holdScroll * range);
    (held ? findings : info).push(heldFinding(run, pass, range));
  };
  for (const frame of frames) {
    const now = new Map<string, { readonly key: string; readonly text: string }>();
    for (const [key, texts] of Object.entries(frame.covers ?? {}))
      for (const text of texts) now.set(JSON.stringify([key, text.id]), { key, text: text.name });
    for (const id of [...open.keys()]) if (!now.has(id)) close(id);
    for (const [id, pair] of now) {
      const run = open.get(id);
      if (run === undefined) open.set(id, { ...pair, first: frame, last: frame, travel: 0 });
      else {
        run.travel += Math.abs((frame.scrollY ?? 0) - (run.last.scrollY ?? 0));
        run.last = frame;
      }
    }
  }
  for (const id of [...open.keys()]) close(id);
  return { findings, info };
}
