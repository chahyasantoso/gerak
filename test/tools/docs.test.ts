import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import * as core from "../../src/core/index.ts";
import * as dom from "../../src/dom/index.ts";
import * as moves from "../../src/moves/index.ts";
import * as three from "../../src/three/index.ts";
import { closestNames, docEntries, docEntry } from "../../src/tools/docs.ts";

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

  it("prints an entry, lists names, and reports closest names on unknown input", async () => {
    const spring = await runCli(["docs", "springTo"]);
    expect(spring.code).toBe(0);
    expect(spring.stdout.trim()).toBe(docEntry(ENGINE_MD, "springTo"));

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
