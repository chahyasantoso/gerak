import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The examples' checks: each must exit 0. They play in real time, so they stay out of `check`. */
export const RUNS = [
  ["check", "examples/jar/index.html", "examples/jar/clicks.json"],
  ["replay", "examples/jar/index.html", "examples/jar/clicks.json"],
  ["check", "examples/reel/index.html", "examples/reel/reel.json"],
  ["replay", "examples/reel/index.html", "examples/reel/reel.json"],
  ["check", "examples/hands/index.html", "examples/hands/touch.json"],
  ["replay", "examples/hands/index.html", "examples/hands/touch.json"],
  ["check", "examples/hands/motion.js", "examples/hands/motion.json"],
];

function runOne([command, subject, script]) {
  return new Promise((resolve) => {
    // A page is served from a folder; a motion module runs as it is.
    const folder = subject.endsWith(".html") ? ["."] : [];
    const args = ["dist/tools/bin.js", command, ...folder, subject, script];
    const child = spawn(process.execPath, args, { cwd: root });
    let output = "";
    child.stdout?.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr?.on("data", (chunk) => {
      output += chunk;
    });
    child.on("close", (status) => {
      resolve({ label: `${command} ${subject}`, status: status ?? 1, output });
    });
    child.on("error", (error) => {
      resolve({ label: `${command} ${subject}`, status: 1, output: String(error) });
    });
  });
}

export async function examples(log = console.log) {
  const results = await Promise.all(RUNS.map(runOne));
  let exitCode = 0;
  for (const { label, status, output } of results) {
    if (status !== 0) {
      log(`FAIL ${label}`);
      log(output.trimEnd());
      exitCode = 1;
    } else {
      log(`PASS ${label}`);
    }
  }
  return exitCode;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await examples();
