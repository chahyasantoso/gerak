import { describe, expect, it } from "vitest";
import { launchArgs } from "../../src/tools/page.ts";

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
