import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

function node(args: readonly string[]): { code: number | null; out: string } {
  const run = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
  return { code: run.status, out: `${run.stdout}${run.stderr}` };
}

describe("the built package", () => {
  it("loads gerak, gerak/moves, gerak/dom and gerak/three in Node by their export names", () => {
    const run = node([
      "--input-type=module",
      "-e",
      'for (const name of ["gerak", "gerak/moves", "gerak/dom", "gerak/three"]) await import(name); console.log("loaded");',
    ]);

    expect(run.out.trim()).toBe("loaded");
    expect(run.code).toBe(0);
  });

  it("type-checks a user's file against the built declarations", () => {
    const configPath = join(ROOT, "test", "repo", "consumer", "tsconfig.json");
    const read = ts.readConfigFile(configPath, ts.sys.readFile);
    const config = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(configPath));
    const program = ts.createProgram(config.fileNames, config.options);
    const problems = ts
      .getPreEmitDiagnostics(program)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));

    expect(problems).toEqual([]);
  });

  it("runs the gerak bin, which names its commands", () => {
    const run = node(["dist/tools/bin.js"]);

    expect(run.out).toContain("render | replay | check");
    expect(run.code).toBe(2);
  });
});
