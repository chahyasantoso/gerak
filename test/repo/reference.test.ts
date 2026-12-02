import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

describe("the moves reference", () => {
  it("matches what the source's types and doc comments generate", () => {
    const run = spawnSync(process.execPath, ["scripts/reference.mjs", "--check"], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 120_000,
    });

    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
  });
});
