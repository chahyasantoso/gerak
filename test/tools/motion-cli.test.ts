import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const MOTION = "test/tools/motion";

async function runCli(
  args: readonly string[],
): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      ["dist/tools/bin.js", ...args],
      { cwd: ROOT, timeout: 10_000 },
    );
    return { code: 0, stdout, stderr };
  } catch (error: unknown) {
    if (error !== null && typeof error === "object" && "code" in error) {
      const code = typeof error.code === "number" ? error.code : 1;
      const stdout = "stdout" in error && typeof error.stdout === "string" ? error.stdout : "";
      const stderr = "stderr" in error && typeof error.stderr === "string" ? error.stderr : "";
      return { code, stdout, stderr };
    }
    throw error;
  }
}

describe("E55: gerak check <module> <script.json> runs the motion check", () => {
  it(
    "exits 0 with a clean report on the reference cookie module",
    { timeout: 10_000 },
    async () => {
      const result = await runCli(["check", `${MOTION}/cookie.mjs`, `${MOTION}/cookie.json`]);
      expect(result.stderr).toBe("");
      expect(result.code).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({ clean: true, jumps: [] });
    },
  );

  it("exits 1 and names the jump on a broken module", { timeout: 10_000 }, async () => {
    const result = await runCli([
      "check",
      `${MOTION}/cookie-snap-add.mjs`,
      `${MOTION}/cookie.json`,
    ]);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain("jar-cookie position jumps");
  });

  it("exits 1 with the reason on a script that does not parse", { timeout: 10_000 }, async () => {
    const result = await runCli(["check", `${MOTION}/cookie.mjs`, "package.json"]);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("bursts");
  });

  it("prints the usage for two arguments that name no module", { timeout: 10_000 }, async () => {
    const result = await runCli(["check", "folder", "page.html"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("gerak check <motion.js|.mjs|.ts> <script.json>");
  });
});
