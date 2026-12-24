import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

/** Empties dist/, compiles src/ with declarations, and bundles the browser entry, as it is and minified. */
export function build(log = console.log) {
  rmSync(`${root}dist`, { recursive: true, force: true });
  const run = spawnSync(process.execPath, [tsc, "-p", `${root}tsconfig.build.json`], {
    cwd: root,
    encoding: "utf8",
  });
  if (run.status !== 0) {
    log("FAIL build");
    log(`${run.stdout ?? ""}${run.stderr ?? ""}`.trimEnd());
    return 1;
  }
  try {
    for (const minify of [false, true])
      buildSync({
        entryPoints: [`${root}src/browser.ts`],
        outfile: `${root}dist/gerak.browser${minify ? ".min" : ""}.js`,
        bundle: true,
        format: "esm",
        minify,
      });
  } catch (error) {
    log("FAIL build");
    log(error instanceof Error ? error.message : String(error));
    return 1;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = build();
