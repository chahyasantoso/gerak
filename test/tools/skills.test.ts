import { execFile } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as core from "../../src/core/index.ts";
import * as dom from "../../src/dom/index.ts";
import * as moves from "../../src/moves/index.ts";
import * as three from "../../src/three/index.ts";
import { docEntries } from "../../src/tools/docs.ts";
import { checkSkills, installSkills } from "../../src/tools/skills.ts";
import { namedFiles } from "./skill-examples.ts";

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SKILLS = join(ROOT, "skills");
const ENGINE_MD = join(ROOT, "docs", "engine.md");
const INDEX_FILES = [
  "src/core/index.ts",
  "src/moves/index.ts",
  "src/dom/index.ts",
  "src/three/index.ts",
] as const;
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const FENCE = /^\s*```/;

/** Code-span names that are neither an export nor a docs entry: a fact of the page, the CLI, a script or a report. */
const ALLOWED: ReadonlySet<string> = new Set([
  // Pose keys and CSS properties.
  "x",
  "y",
  "rotate",
  "scale",
  "scaleX",
  "scaleY",
  "opacity",
  "transform",
  "width",
  "filter",
  // DOM events.
  "resize",
  "ResizeObserver",
  // Options of an export.
  "part",
  "band",
  "axis",
  "fn",
  // Three.js and DOM names on a node.
  "Object3D",
  "renderOrder",
  "id",
  "name",
  // CLI commands.
  "check",
  "render",
  "replay",
  // Script steps and writer options.
  "track",
  "follow",
  "call",
  "sweep",
  "probe",
  "gesture",
  "frame",
  "custom",
  // Report fields.
  "errors",
  "followed",
  "moved",
  "jumps",
  "settledOff",
  "frameRate",
  "findings",
  "clean",
  "info",
  "stillMoving",
  "diagnostics",
  "script",
  "notes",
  "reduced",
]);

/** The names an index file exports in its `export { ... }` and `export type { ... }` lists and its declarations. */
function typeExportNames(source: string): string[] {
  if (/export\s*\*/.test(source)) throw new Error("an index file uses export *; list its names");
  const names: string[] = [];
  for (const match of source.matchAll(/export\s+(?:type|interface)\s+([A-Za-z_$][\w$]*)/g)) {
    names.push(match[1] ?? "");
  }
  for (const match of source.matchAll(/export\s*(?:type\s*)?\{([^}]*)\}/g)) {
    for (const item of (match[1] ?? "").split(",")) {
      const name = item.trim().replace(/^type\s+/, "");
      if (name !== "") names.push(name.split(/\s+as\s+/).pop() ?? name);
    }
  }
  return names;
}

const runtimeNames = [core, moves, dom, three].flatMap((module) => Object.keys(module));
const typeNames = INDEX_FILES.flatMap((file) =>
  typeExportNames(readFileSync(join(ROOT, file), "utf8")),
);
const docNames = docEntries(readFileSync(ENGINE_MD, "utf8")).map((entry) => entry.name);
const KNOWN: ReadonlySet<string> = new Set([
  ...runtimeNames,
  ...typeNames,
  ...docNames,
  ...ALLOWED,
]);

interface Unknown {
  readonly name: string;
  readonly line: number;
}

/** The names in the files a skill page shows whole, which another test runs. */
function ownNames(markdown: string): string[] {
  return [...namedFiles(markdown).values()].flatMap(
    (code) => code.match(/[A-Za-z_$][\w$]*/g) ?? [],
  );
}

/**
 * The bare identifiers in the inline code spans of `markdown` that neither `known` nor its own files have, with
 * 1-based lines; fences skipped.
 */
function unknownNames(markdown: string, known: ReadonlySet<string>): Unknown[] {
  const found: Unknown[] = [];
  const own = new Set(ownNames(markdown));
  let fenced = false;
  const lines = markdown.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (FENCE.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    for (const span of line.matchAll(/`([^`]+)`/g)) {
      const name = span[1] ?? "";
      if (IDENTIFIER.test(name) && !known.has(name) && !own.has(name))
        found.push({ name, line: i + 1 });
    }
  }
  return found;
}

/** Every file under `dir`, as absolute paths, sorted. */
function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true })
    .map((entry) => join(dir, String(entry)))
    .filter((path) => statSync(path).isFile())
    .sort();
}

const SKILL_MARKDOWN = filesIn(SKILLS).filter((path) => path.endsWith(".md"));
const SHIPPED = filesIn(SKILLS);

async function runCli(
  args: readonly string[],
): Promise<{ readonly code: number; readonly stdout: string }> {
  try {
    const { stdout } = await execFileAsync(process.execPath, ["dist/tools/bin.js", ...args], {
      cwd: ROOT,
      timeout: 60_000,
    });
    return { code: 0, stdout };
  } catch (error: unknown) {
    if (error !== null && typeof error === "object" && "code" in error) {
      const code = typeof error.code === "number" ? error.code : 1;
      const stdout = "stdout" in error && typeof error.stdout === "string" ? error.stdout : "";
      return { code, stdout };
    }
    throw error;
  }
}

describe("E69: agent skills", () => {
  it("names only exports, docs entries and the allowlist in skill code spans", () => {
    const offenses = SKILL_MARKDOWN.flatMap((file) =>
      unknownNames(readFileSync(file, "utf8"), KNOWN).map(
        (unknown) => `${relative(ROOT, file)}:${unknown.line} \`${unknown.name}\``,
      ),
    );
    expect(offenses).toEqual([]);
  });

  it("reports a code-span name that is not an export", () => {
    const found = unknownNames("Fill it with `viewSize` and `viewSize3d`.\n", KNOWN);
    expect(found).toEqual([{ name: "viewSize", line: 1 }]);
  });

  it("resolves every `gerak docs <name>` to a docs entry", () => {
    const offenses: string[] = [];
    for (const file of SKILL_MARKDOWN) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, i) => {
        for (const match of line.matchAll(/gerak docs ([A-Za-z_$][\w$]*(?:\.\w+)*)/g)) {
          const name = match[1] ?? "";
          if (!docNames.includes(name))
            offenses.push(`${relative(ROOT, file)}:${i + 1} gerak docs ${name}`);
        }
      });
    }
    expect(offenses).toEqual([]);
  });

  it("resolves every relative markdown link to an existing file", () => {
    const offenses: string[] = [];
    for (const file of SKILL_MARKDOWN) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, i) => {
        for (const match of line.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
          const target = match[1] ?? "";
          if (/^(?:https?:|mailto:|#)/.test(target)) continue;
          const path = resolve(dirname(file), target.split("#")[0] ?? "");
          if (!existsSync(path)) offenses.push(`${relative(ROOT, file)}:${i + 1} ${target}`);
        }
      });
    }
    expect(offenses).toEqual([]);
  });

  it("gives each SKILL.md a name equal to its folder, a description, and at most 100 lines", () => {
    const skills = SKILL_MARKDOWN.filter((file) => basename(file) === "SKILL.md");
    expect(skills.length).toBeGreaterThan(0);
    for (const file of skills) {
      const text = readFileSync(file, "utf8");
      const lines = text.replace(/\r?\n$/, "").split(/\r?\n/);
      const end = lines.indexOf("---", 1);
      expect(lines[0], file).toBe("---");
      expect(end, file).toBeGreaterThan(0);
      const front = lines.slice(1, end).join("\n");
      const name = /^name:\s*(.+)$/m.exec(front)?.[1]?.trim();
      expect(name, file).toBe(basename(dirname(file)));
      expect(/^description:\s*\S/m.test(front), file).toBe(true);
      expect(lines.length, file).toBeLessThanOrEqual(100);
    }
  });

  describe("installing and checking", () => {
    let dir = "";

    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), "gerak-skills-"));
    });

    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it("installs every shipped file byte for byte, and checks clean", async () => {
      await installSkills(dir);
      for (const file of SHIPPED) {
        const installed = join(dir, relative(SKILLS, file));
        expect(readFileSync(installed), installed).toEqual(readFileSync(file));
      }
      expect(await checkSkills(dir)).toEqual([]);
    });

    it("reports a differing, a missing and an extra file, and leaves other folders alone", async () => {
      const other = join(dir, "other-skill", "SKILL.md");
      await mkdir(dirname(other), { recursive: true });
      await writeFile(other, "not a gerak skill\n");

      await installSkills(dir);
      appendFileSync(join(dir, "gerak", "SKILL.md"), "edited\n");
      await rm(join(dir, "gerak", "references", "3d.md"));
      writeFileSync(join(dir, "gerak", "notes.md"), "extra\n");

      expect(await checkSkills(dir)).toEqual([
        { path: "gerak/SKILL.md", kind: "differs" },
        { path: "gerak/notes.md", kind: "extra" },
        { path: "gerak/references/3d.md", kind: "missing" },
      ]);

      await installSkills(dir);
      expect(await checkSkills(dir)).toEqual([]);
      expect(existsSync(join(dir, "gerak", "notes.md"))).toBe(false);
      expect(await readFile(other, "utf8")).toBe("not a gerak skill\n");
    });

    it("runs the bin: install, check clean, then a change exits 1 and names the file", async () => {
      const install = await runCli(["skills", "--dir", dir]);
      expect(install.code).toBe(0);
      expect(install.stdout).toContain("wrote gerak/SKILL.md");

      const clean = await runCli(["skills", "--dir", dir, "--check"]);
      expect(clean.code).toBe(0);

      appendFileSync(join(dir, "gerak", "SKILL.md"), "edited\n");
      const changed = await runCli(["skills", "--dir", dir, "--check"]);
      expect(changed.code).toBe(1);
      expect(changed.stdout).toContain("gerak/SKILL.md");
    });
  });
});
