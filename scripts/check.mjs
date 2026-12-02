import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The gate sets, each in order; a run stops at the first step that fails and prints only its log. */
export const SETS = {
  default: ["format:check", "typecheck", "build", "test"],
  browser: ["build", "test:browser"],
  measure: ["build", "test:measure"],
};

/** The default set: what every commit passes. */
export const STEPS = SETS.default;

function execute(step) {
  const run = spawnSync(`npm run --silent ${step}`, { cwd: root, encoding: "utf8", shell: true });
  return { code: run.status ?? 1, log: `${run.stdout ?? ""}${run.stderr ?? ""}` };
}

function seconds(since) {
  return `${((performance.now() - since) / 1000).toFixed(1)} s`;
}

export function check(steps = STEPS, log = console.log) {
  for (const step of steps) {
    log(`RUN  ${step}`);
    const started = performance.now();
    const result = execute(step);
    if (result.code === 0) {
      log(`PASS ${step} (${seconds(started)})`);
      continue;
    }
    log(`FAIL ${step} (${seconds(started)})`);
    if (result.log.length > 0) log(result.log.trimEnd());
    return result.code;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = process.argv[2] ?? "default";
  const steps = Object.hasOwn(SETS, name) ? SETS[name] : undefined;
  if (steps === undefined) {
    console.error(`check: no gate set ${name}; the sets are ${Object.keys(SETS).join(", ")}`);
    process.exitCode = 2;
  } else process.exitCode = check(steps);
}
