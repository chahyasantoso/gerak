export interface DocEntry {
  readonly name: string;
  readonly text: string;
}

const ENTRY_START =
  /^- (?:`([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)(?:`|\()|\*\*`([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)`\*\*)/;
const PARAGRAPH_START = /^`([A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*)\(/;
const FENCE = /^\s*```/;

/** Parses defining entries from `docs/engine.md`, in page order: top-level list items naming `name` or
 * `owner.method`, and paragraphs that open with an `owner.method(` call. */
export function docEntries(markdown: string): readonly DocEntry[] {
  const lines = markdown.split(/\r?\n/);
  const entries: DocEntry[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const listed = ENTRY_START.exec(line);
    const listName = listed?.[1] ?? listed?.[2];
    const paragraphName = PARAGRAPH_START.exec(line)?.[1];
    const name = listName ?? paragraphName;
    if (name === undefined) continue;
    const block = [line];
    while (i + 1 < lines.length) {
      const next = lines[i + 1] ?? "";
      if (next.trim() === "") break;
      if (listName !== undefined && !next.startsWith("  ")) break;
      if (listName === undefined && (FENCE.test(next) || next.startsWith("- "))) break;
      i += 1;
      if (FENCE.test(next)) inFence = !inFence;
      block.push(next);
    }
    entries.push({ name, text: block.join("\n").trimEnd() });
  }
  return entries;
}

/** Returns the first defining entry text for `name`, or undefined when absent. */
export function docEntry(markdown: string, name: string): string | undefined {
  return docEntries(markdown).find((entry) => entry.name === name)?.text;
}

/** Every entry whose full name is `name` or whose method part (after the dot) is `name`, in page order. */
export function docEntriesFor(markdown: string, name: string): readonly DocEntry[] {
  return docEntries(markdown).filter(
    (entry) => entry.name === name || entry.name.slice(entry.name.lastIndexOf(".") + 1) === name,
  );
}

/** The page's sections, each from its `## ` heading to the next one. */
export function docSections(markdown: string): readonly DocEntry[] {
  return markdown
    .split(/^(?=## )/m)
    .filter((text) => text.startsWith("## "))
    .map((text) => ({
      name: text.slice(3).split(/\r?\n/, 1)[0]?.trim() ?? "",
      text: text.trimEnd(),
    }));
}

function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const curr = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j] ?? 0;
  }
  return prev[b.length] ?? 0;
}

/** Ranks `names` closest to `wanted` by prefix match, substring match, then edit distance. */
export function closestNames(names: readonly string[], wanted: string, count = 3): string[] {
  const needle = wanted.toLowerCase();
  const unique = [...new Set(names)];
  const scored = unique.map((name) => {
    const lower = name.toLowerCase();
    const tier = lower.startsWith(needle) ? 0 : lower.includes(needle) ? 1 : 2;
    return { name, tier, distance: levenshtein(lower, needle) };
  });
  scored.sort((a, b) => a.tier - b.tier || a.distance - b.distance || a.name.localeCompare(b.name));
  return scored.slice(0, count).map((item) => item.name);
}
