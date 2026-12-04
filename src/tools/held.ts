import type { Finding, Pass } from "./commands.ts";
import { rounded } from "./drawn.ts";
import type { Frame, Script } from "./page.ts";

interface Run {
  readonly key: string;
  readonly text: string;
  readonly first: Frame;
  last: Frame;
}

function heldFinding(run: Run, pass: Pass, scrollRange: number): Finding {
  const entry = run.first.drawn?.[run.key];
  const width = entry?.width ?? 0;
  const height = entry?.height ?? 0;
  const ms = Math.round(run.last.t - run.first.t);
  const travel = Math.abs((run.last.scrollY ?? 0) - (run.first.scrollY ?? 0));
  const share = scrollRange > 0 ? Math.round((travel / scrollRange) * 100) : 0;
  return {
    kind: "heldOverText",
    pass,
    node: run.key,
    box: {
      x: rounded((entry?.x ?? 0) - width / 2, 0.1),
      y: rounded((entry?.y ?? 0) - height / 2, 0.1),
      width: rounded(width, 0.1),
      height: rounded(height, 0.1),
    },
    at: run.first.t,
    scrollY: run.first.scrollY ?? 0,
    detail: `held over ${run.text} for ${ms} ms, ${share}% of the scroll`,
  };
}

/** Each continuous run of reads in which a key covers one text element: a run longer than `holdMs`
 * or travelling more than `holdScroll` of the scroll range is one finding at its first read, else info. */
export function heldOverTextIn(
  frames: readonly Frame[],
  pass: Pass,
  script: Pick<Script, "holdMs" | "holdScroll">,
): { readonly findings: Finding[]; readonly info: Finding[] } {
  const holdMs = script.holdMs ?? 300;
  const holdScroll = script.holdScroll ?? 0.05;
  const findings: Finding[] = [];
  const info: Finding[] = [];
  const open = new Map<string, Run>();
  const close = (id: string): void => {
    const run = open.get(id);
    if (run === undefined) return;
    open.delete(id);
    const range = Math.max(run.first.scrollRange ?? 0, run.last.scrollRange ?? 0);
    const ms = run.last.t - run.first.t;
    const travel = Math.abs((run.last.scrollY ?? 0) - (run.first.scrollY ?? 0));
    const held = ms > holdMs || (range > 0 && travel > holdScroll * range);
    (held ? findings : info).push(heldFinding(run, pass, range));
  };
  for (const frame of frames) {
    const now = new Map<string, { readonly key: string; readonly text: string }>();
    for (const [key, texts] of Object.entries(frame.covers ?? {}))
      for (const text of texts) now.set(JSON.stringify([key, text]), { key, text });
    for (const id of [...open.keys()]) if (!now.has(id)) close(id);
    for (const [id, pair] of now) {
      const run = open.get(id);
      if (run === undefined) open.set(id, { ...pair, first: frame, last: frame });
      else run.last = frame;
    }
  }
  for (const id of [...open.keys()]) close(id);
  return { findings, info };
}
