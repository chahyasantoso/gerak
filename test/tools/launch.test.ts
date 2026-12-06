import { describe, expect, it } from "vitest";
import { launchArgs, missingPlaywrightMessage } from "../../src/tools/page.ts";

describe("E58: each launch mode passes its own Chromium flags", () => {
  const software = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

  it("draws WebGL on SwiftShader in software mode", () => {
    expect(launchArgs("software")).toEqual(software);
  });

  it("adds frame control in deterministic mode", () => {
    expect(launchArgs("deterministic")).toEqual([
      ...software,
      "--deterministic-mode",
      "--enable-begin-frame-control",
    ]);
  });

  it("draws on the GPU in gpu mode, with SwiftShader as the fallback", () => {
    expect(launchArgs("gpu")).toEqual([
      "--use-gl=angle",
      "--use-angle=default",
      "--enable-unsafe-swiftshader",
    ]);
  });

  it("never disables the GPU", () => {
    for (const mode of ["software", "gpu", "deterministic"] as const)
      expect(launchArgs(mode)).not.toContain("--disable-gpu");
  });
});

describe("E74: missing playwright-core message", () => {
  it("names installed Chromium builds and their revisions when present", () => {
    const message = missingPlaywrightMessage(
      ["firefox-1495", "chromium_headless_shell-1254", "chromium-1254", "webkit-2215"],
      "/cache/ms-playwright",
    );
    expect(message).toContain("chromium-1254");
    expect(message).toContain("chromium_headless_shell-1254");
    expect(message).toContain("/cache/ms-playwright");
    expect(message).not.toContain("firefox-1495");
    expect(message).not.toContain("webkit-2215");
    expect(message).toContain("matches");
    expect(message).toContain("npx playwright-core install chromium-headless-shell");
  });

  it("tells how to install playwright-core and Chromium when none is installed", () => {
    const message = missingPlaywrightMessage(["firefox-1495", ".links"], "/cache/ms-playwright");
    expect(message).toContain("npm i -D playwright-core");
    expect(message).toContain("npx playwright-core install chromium-headless-shell");
    expect(message).not.toContain("firefox-1495");
  });
});
