import type { Dirent } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SHIPPED = fileURLToPath(new URL("../../skills/", import.meta.url));

/** An installed file that differs from the shipped file at `path`: missing, differs, or extra (no skill ships it). */
export interface SkillDifference {
  readonly path: string;
  readonly kind: "missing" | "differs" | "extra";
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** The files under `root/prefix`, as `/`-separated paths from `root`, sorted; none when the folder is absent. */
async function filesUnder(root: string, prefix = ""): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await readdir(join(root, prefix), { withFileTypes: true });
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
  const found: string[] = [];
  for (const entry of entries) {
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found.push(...(await filesUnder(root, path)));
    else if (entry.isFile()) found.push(path);
  }
  return found.sort();
}

/** The shipped skill folders, by name, sorted. */
async function shippedSkills(): Promise<string[]> {
  const entries = await readdir(SHIPPED, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** Each shipped file's path from `skills/` mapped to its absolute source path. */
async function shippedFiles(): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const skill of await shippedSkills()) {
    for (const path of await filesUnder(SHIPPED, skill)) files.set(path, join(SHIPPED, path));
  }
  return files;
}

/** Files inside the shipped skill folders of `dir` that no skill ships. */
async function extraFiles(dir: string, shipped: ReadonlyMap<string, string>): Promise<string[]> {
  const extra: string[] = [];
  for (const skill of await shippedSkills()) {
    for (const path of await filesUnder(dir, skill)) if (!shipped.has(path)) extra.push(path);
  }
  return extra.sort();
}

async function readIfPresent(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}

/**
 * Makes each shipped skill folder under `dir` mirror the shipped one byte for byte: writes every shipped file and
 * removes the files inside those folders that are not shipped. Other folders in `dir` are not touched.
 * Returns the written paths.
 */
export async function installSkills(dir: string): Promise<string[]> {
  const shipped = await shippedFiles();
  for (const path of await extraFiles(dir, shipped)) await rm(join(dir, path));
  for (const [path, source] of shipped) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), await readFile(source));
  }
  return [...shipped.keys()];
}

/** The differences between the shipped skill files and those under `dir`, sorted by path; empty when up to date. */
export async function checkSkills(dir: string): Promise<SkillDifference[]> {
  const shipped = await shippedFiles();
  const differences: SkillDifference[] = [];
  for (const [path, source] of shipped) {
    const installed = await readIfPresent(join(dir, path));
    if (installed === undefined) differences.push({ path, kind: "missing" });
    else if (!installed.equals(await readFile(source))) differences.push({ path, kind: "differs" });
  }
  for (const path of await extraFiles(dir, shipped)) differences.push({ path, kind: "extra" });
  return differences.sort((a, b) => (a.path < b.path ? -1 : 1));
}
