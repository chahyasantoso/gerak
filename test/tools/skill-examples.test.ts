import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as core from "../../src/core/index.ts";
import * as dom from "../../src/dom/index.ts";
import * as moves from "../../src/moves/index.ts";
import * as rig from "../../src/rig/index.ts";
import * as three from "../../src/three/index.ts";
import { checkMotion, parseMotionScript } from "../../src/tools/index.ts";
import { examples, inProject, skillPages } from "./skill-examples.ts";

const EXPORTS: Readonly<Record<string, object>> = {
  gerak: core,
  "gerak/dom": dom,
  "gerak/moves": moves,
  "gerak/rig": rig,
  "gerak/three": three,
};

/** The names a page's code imports that gerak does not export, as "name from module". */
function unknownImports(text: string): string[] {
  return [...text.matchAll(/import \{([^}]*)\} from "(gerak[^"]*)"/g)].flatMap(
    ([, names = "", from = ""]) =>
      names
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "" && !(name in (EXPORTS[from] ?? {})))
        .map((name) => `${name} from ${from}`),
  );
}

const checked = examples().filter(({ files }) => files.has("script.json"));

describe("E123: the code in the skills runs", () => {
  it("imports only what gerak exports", () => {
    const wrong = skillPages().flatMap(({ path, text }) =>
      unknownImports(text).map((name) => `${path}: ${name}`),
    );
    expect(wrong).toEqual([]);
    expect(unknownImports('import { spingTo } from "gerak/moves"')).toEqual([
      "spingTo from gerak/moves",
    ]);
  });

  it.each(checked)("$page: its motion module checks clean", async (example) => {
    const report = await inProject(example, (folder) =>
      checkMotion(
        join(folder, "motion.js"),
        parseMotionScript(example.files.get("script.json") ?? ""),
      ),
    );
    expect(report).toMatchObject({
      clean: true,
      errors: [],
      jumps: [],
      settledOff: [],
      frameRate: [],
      reduced: [],
      notes: [],
    });
  });

  it("has an example for each new way to move things", () => {
    expect(checked.map(({ page }) => page).sort()).toEqual([
      "derived",
      "reduced-motion",
      "start",
      "touch",
    ]);
  });
});
