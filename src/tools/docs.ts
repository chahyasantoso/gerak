export interface DocEntry {
  readonly name: string;
  readonly text: string;
}

const ENTRY_START =
  /^- (?:`([A-Za-z_$][A-Za-z0-9_$]*)(?:`|\()|\*\*`([A-Za-z_$][A-Za-z0-9_$]*)`\*\*)/;
const FENCE = /^\s*```/;

/** Parses top-level defining list entries from `docs/engine.md`, in page order. */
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
    const match = ENTRY_START.exec(line);
    const name = match?.[1] ?? match?.[2];
    if (name === undefined) continue;
    const block = [line];
    while (i + 1 < lines.length) {
      const next = lines[i + 1] ?? "";
      if (next.trim() === "" || !next.startsWith("  ")) break;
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
