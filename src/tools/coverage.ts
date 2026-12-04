import { followOf, type Frame, type Script, type Session } from "./page.ts";

/** Over 1 px both in the viewport and relative to the page between two consecutive reads. */
const MOVE_PX = 1;

/** The keys whose shown centre moved between two consecutive frames, in the viewport and on the page
 * (viewport move plus scroll), so a still fixed node and a still in-flow node have not moved. */
export function movedIn(frames: readonly Frame[]): Set<string> {
  const moved = new Set<string>();
  for (let i = 1; i < frames.length; i += 1) {
    const before = frames[i - 1];
    const after = frames[i];
    if (before === undefined || after === undefined) continue;
    const scrolled = (after.scrollY ?? 0) - (before.scrollY ?? 0);
    for (const [key, place] of Object.entries(after.seen)) {
      const was = before.seen[key];
      if (was === undefined) continue;
      const dx = Math.abs(place.x - was.x);
      const dy = place.y - was.y;
      const inViewport = dx > MOVE_PX || Math.abs(dy) > MOVE_PX;
      const onPage = dx > MOVE_PX || Math.abs(dy + scrolled) > MOVE_PX;
      if (inViewport && onPage) moved.add(key);
    }
  }
  return moved;
}

/** Whether a reader key belongs to a follow name: the name itself or the name and `#n`. */
function ofName(key: string, name: string): boolean {
  return key === name || key.startsWith(`${name}#`);
}

function matched(frame: Frame, target: Target): boolean {
  for (const [key, entry] of Object.entries(frame.drawn ?? {}))
    switch (target.kind) {
      case "track":
        if (entry.from === "track") return true;
        break;
      case "follow":
        if (entry.from === "follow" && ofName(key, target.name)) return true;
        break;
    }
  return false;
}

type Target =
  | { readonly kind: "track"; readonly selector: string }
  | { readonly kind: "follow"; readonly name: string };

function label(target: Target): string {
  switch (target.kind) {
    case "track":
      return `track selector \`${target.selector}\``;
    case "follow":
      return `follow name \`${target.name}\``;
  }
}

/** Coverage errors of the virtual sessions: nothing followed at load, a target never matched, and
 * nothing moved; `moved` is how many followed keys moved in any of them. */
export function coverageOf(
  script: Script,
  sessions: readonly Session[],
): { readonly errors: readonly string[]; readonly moved: number } {
  const targets: Target[] = [];
  if (script.track !== undefined) targets.push({ kind: "track", selector: script.track });
  for (const name of followOf(script)) targets.push({ kind: "follow", name });
  const frames = sessions.flatMap((session) => session.frames);
  const moved = new Set(sessions.flatMap((session) => [...movedIn(session.frames)]));
  const errors: string[] = [];
  const atLoad = sessions.flatMap((session) => session.frames.slice(0, 1));
  const loadEmpty = atLoad.every((frame) => Object.keys(frame.drawn ?? {}).length === 0);
  const never = targets.filter((target) => !frames.some((frame) => matched(frame, target)));
  if (loadEmpty)
    errors.push(`nothing followed at load: ${targets.map(label).join(" and ")} matched no node`);
  if (!loadEmpty || never.length < targets.length)
    for (const target of never) errors.push(`${label(target)} matched no node in any frame`);
  if (never.length < targets.length && moved.size === 0)
    errors.push("no followed node moved: clean would only mean no page errors");
  return { errors, moved: moved.size };
}
