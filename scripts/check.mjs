import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The gates, in order; the run stops at the first that fails and prints only its log. */
export const STEPS = ["format:check", "typecheck", "build", "test"];

function execute(step) {
  const run = spawnSync(`npm run --silent ${step}`, { cwd: root, encoding: "utf8", shell: true });
  return { code: run.status ?? 1, log: `${run.stdout ?? ""}${run.stderr ?? ""}` };
}

export function check(steps = STEPS, log = console.log) {
  for (const step of steps) {
    const result = execute(step);
    if (result.code === 0) {
      log(`PASS ${step}`);
      continue;
    }
    log(`FAIL ${step}`);
    if (result.log.length > 0) log(result.log.trimEnd());
    return result.code;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = check();
