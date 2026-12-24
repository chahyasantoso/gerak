import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import * as core from "../../src/core/index.ts";
import * as dom from "../../src/dom/index.ts";
import * as moves from "../../src/moves/index.ts";
import * as three from "../../src/three/index.ts";
import { closestNames, docEntries, docEntriesFor, docEntry } from "../../src/tools/docs.ts";

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const ENGINE_MD = readFileSync(new URL("../../docs/engine.md", import.meta.url), "utf8");

async function runCli(
  args: readonly string[],
): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      ["dist/tools/bin.js", ...args],
      { cwd: ROOT, timeout: 60_000 },
    );
    return { code: 0, stdout, stderr };
  } catch (error: unknown) {
    if (error !== null && typeof error === "object" && "code" in error) {
      const code = typeof error.code === "number" ? error.code : 1;
      const stdout = "stdout" in error && typeof error.stdout === "string" ? error.stdout : "";
      const stderr = "stderr" in error && typeof error.stderr === "string" ? error.stderr : "";
      return { code, stdout, stderr };
    }
    throw error;
  }
}

describe("E48: gerak docs and engine.md entries", () => {
  it("parses defining entries, skips fenced lines, and keeps continuations", () => {
    const sample = [
      "# Sample",
      "",
      "```md",
      "- `ignored()` inside a code fence.",
      "```",
      "",
      "- **`alpha`** `{ x }`. First line.",
      "  Second line.",
      "  Third line.",
      "- `beta(a, b)`: One line.",
      "- `gamma` is a constant.",
      "- Not an entry.",
    ].join("\n");

    const entries = docEntries(sample);
    expect(entries).toEqual([
      {
        name: "alpha",
        text: "- **`alpha`** `{ x }`. First line.\n  Second line.\n  Third line.",
      },
      { name: "beta", text: "- `beta(a, b)`: One line." },
      { name: "gamma", text: "- `gamma` is a constant." },
    ]);
    expect(docEntry(sample, "beta")).toBe("- `beta(a, b)`: One line.");
    expect(docEntry(sample, "ignored")).toBeUndefined();
    expect(closestNames(["springTo", "spring", "easeTo", "arc"], "spr")).toEqual([
      "spring",
      "springTo",
      "arc",
    ]);
  });

  it("has exactly one defining entry in docs/engine.md for every runtime export", () => {
    const exports = [
      ...new Set([
        ...Object.keys(core),
        ...Object.keys(moves),
        ...Object.keys(dom),
        ...Object.keys(three),
      ]),
    ].sort();
    const entries = docEntries(ENGINE_MD);
    const counts = new Map<string, number>();
    for (const entry of entries) counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1);

    const missing = exports.filter((name) => (counts.get(name) ?? 0) === 0);
    const duplicates = exports.filter((name) => (counts.get(name) ?? 0) > 1);
    expect(missing).toEqual([]);
    expect(duplicates).toEqual([]);
  });

  it("prints an entry or a section, lists names, and reports closest names on unknown input", async () => {
    const spring = await runCli(["docs", "springTo"]);
    expect(spring.code).toBe(0);
    expect(spring.stdout.trim()).toBe(docEntry(ENGINE_MD, "springTo"));

    const section = await runCli(["docs", "on a phone"]);
    expect(section.code).toBe(0);
    expect(section.stdout).toMatch(/^## On a phone\n/);
    expect(section.stdout).toContain("createFrameRecorder");
    expect(section.stdout.match(/^## /gm)).toHaveLength(1);

    const missing = await runCli(["docs", "noSuchMove"]);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain("closest:");

    const list = await runCli(["docs"]);
    expect(list.code).toBe(0);
    const listed = list.stdout.trim().split(/\r?\n/);
    expect(listed).toContain("springTo");
    expect(listed).toContain("createEngine");
  });
});

describe("E93: method entries in engine.md and gerak docs", () => {
  it("parses owner.method list items and paragraphs that open with an owner.method call", () => {
    const sample = [
      "- `element.cut()` marks a cut.",
      "  Second line.",
      "",
      "`engine.watch(signal, fn)` calls fn",
      "once per tick.",
      "",
      "`springTo`, `kick` carry speed.",
      "- `scroll.cross(at, listener)` fires on a pass.",
    ].join("\n");

    expect(docEntries(sample)).toEqual([
      { name: "element.cut", text: "- `element.cut()` marks a cut.\n  Second line." },
      { name: "engine.watch", text: "`engine.watch(signal, fn)` calls fn\nonce per tick." },
      { name: "scroll.cross", text: "- `scroll.cross(at, listener)` fires on a pass." },
    ]);
    expect(docEntriesFor(sample, "cross").map((entry) => entry.name)).toEqual(["scroll.cross"]);
    expect(docEntriesFor(sample, "engine.watch").map((entry) => entry.name)).toEqual([
      "engine.watch",
    ]);
  });

  it("has an entry for every function on an engine, an element, a run, a value and a timeline", () => {
    const clock = core.createManualClock(0);
    const writer = core.createCollectingWriter<{ readonly name: string }>(clock);
    const engine = core.createEngine({ clock, writer });
    const element = engine.element({ name: "a" }, { x: 0 });
    const objects: Readonly<Record<string, object>> = {
      engine,
      element,
      run: element.run((t) => (t > 10 ? null : { x: t }), {}),
      value: engine.value(0),
      timeline: core.createTimeline({ clock, writer, ms: 100, build: () => undefined }),
    };
    const missing: string[] = [];
    for (const [owner, object] of Object.entries(objects))
      for (const [name, member] of Object.entries(object))
        if (typeof member === "function" && docEntriesFor(ENGINE_MD, name).length === 0)
          missing.push(`${owner}.${name}`);
    expect(missing).toEqual([]);
  });

  it("prints every entry for a method name", async () => {
    const cross = await runCli(["docs", "cross"]);
    expect(cross.code).toBe(0);
    expect(cross.stdout).toContain("`engine.cross(signal, at, listener)`");
    expect(cross.stdout).toContain("`scroll.cross(at, listener)`");
  });
});
