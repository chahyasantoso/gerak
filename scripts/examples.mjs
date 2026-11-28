import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The examples' checks: each must exit 0. They play in real time, so they stay out of `check`. */
export const RUNS = [
  ["check", "examples/jar/index.html", "examples/jar/clicks.json"],
  ["replay", "examples/jar/index.html", "examples/jar/clicks.json"],
  ["check", "examples/reel/index.html", "examples/reel/reel.json"],
  ["replay", "examples/reel/index.html", "examples/reel/reel.json"],
];

export function examples(log = console.log) {
  for (const [command, page, script] of RUNS) {
    const run = spawnSync(process.execPath, ["dist/tools/bin.js", command, ".", page, script], {
      cwd: root,
      encoding: "utf8",
    });
    const label = `${command} ${page}`;
    if (run.status !== 0) {
      log(`FAIL ${label}`);
      log(`${run.stdout ?? ""}${run.stderr ?? ""}`.trimEnd());
      return 1;
    }
    log(`PASS ${label}`);
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = examples();
