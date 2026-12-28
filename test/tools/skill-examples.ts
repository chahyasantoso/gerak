import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { ROOT } from "./fixtures.ts";

const SKILLS = join(ROOT, "skills");
/** A fence that names its file after the language, as in "```js motion.js". */
const NAMED_FENCE = /^```\w+ (\S+)\n([\s\S]*?)^```$/gm;

/** The files one skill page shows whole, by name. */
export interface Example {
  readonly page: string;
  readonly files: ReadonlyMap<string, string>;
}

/** Every markdown file of the skills, as its path from `skills/` and its text. */
export function skillPages(): { readonly path: string; readonly text: string }[] {
  return readdirSync(SKILLS, { recursive: true })
    .map(String)
    .filter((path) => path.endsWith(".md"))
    .map((path) => ({ path, text: readFileSync(join(SKILLS, path), "utf8") }));
}

/** The files a page shows whole, by name. */
export function namedFiles(markdown: string): Map<string, string> {
  return new Map(
    [...markdown.matchAll(NAMED_FENCE)].map(([, name = "", code = ""]) => [name, code]),
  );
}

/** The skill pages that show whole files. */
export function examples(): Example[] {
  return skillPages()
    .map(({ path, text }) => ({ page: basename(path, ".md"), files: namedFiles(text) }))
    .filter(({ files }) => files.size > 0);
}

/** Runs `use` in a folder that holds the example's files, gerak and three, as a user's project would. */
export async function inProject<T>(
  { files }: Example,
  use: (folder: string) => Promise<T>,
): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "gerak-example-"));
  try {
    const installed = join(folder, "node_modules", "gerak");
    await mkdir(dirname(installed));
    await symlink(ROOT, installed, "junction");
    await symlink(
      join(ROOT, "node_modules", "three"),
      join(folder, "node_modules", "three"),
      "junction",
    );
    await writeFile(join(folder, "package.json"), '{ "type": "module" }');
    for (const [name, code] of files) await writeFile(join(folder, name), code);
    return await use(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
