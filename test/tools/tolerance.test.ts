import { describe, expect, it } from "vitest";
import { frameRateTolerance } from "../../src/tools/commands.ts";
import { parseScript } from "../../src/tools/index.ts";

const script = (bursts: unknown[], near?: number) =>
  parseScript(JSON.stringify({ track: "[data-item]", name: "data-item", bursts, near }));

describe("E62: frameRateTolerance is near for live input and 0.5 for click-only scripts", () => {
  it("is 0.5 for a script of clicks, probes and frames", () => {
    expect(
      frameRateTolerance(
        script([[["#a", 50], { click: "#b", after: 10 }, { probe: "p" }, { frame: "f" }]], 3),
      ),
    ).toBe(0.5);
  });

  it("is near, else 8, when a burst has a scroll step", () => {
    expect(frameRateTolerance(script([[{ scroll: 1 }]]))).toBe(8);
    expect(frameRateTolerance(script([[{ scroll: 1 }]], 3))).toBe(3);
  });

  it("is near, else 8, when a burst has a hover step", () => {
    expect(frameRateTolerance(script([[{ hover: "#a" }]]))).toBe(8);
    expect(frameRateTolerance(script([[["#a", 0]], [{ hover: "#a" }]], 2))).toBe(2);
  });
});
