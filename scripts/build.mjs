import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

/** Empties dist/ and compiles src/ into it as JavaScript with declarations. */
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
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = build();
