import { describe, expect, it } from "vitest";
import { particleName, turnedSize } from "../../src/dom/canvas.ts";

describe("E57: the canvas reader's pure parts", () => {
  it("names a particle by its own string `name` field only", () => {
    expect(particleName({ name: "dot" })).toBe("dot");
    expect(particleName({ name: 3 })).toBe("");
    expect(particleName({})).toBe("");
  });

  it("gives the axis-aligned size of a turned box", () => {
    expect(turnedSize(20, 10, 0)).toEqual({ width: 20, height: 10 });
    const quarter = turnedSize(20, 10, 90);
    expect(quarter.width).toBeCloseTo(10, 9);
    expect(quarter.height).toBeCloseTo(20, 9);
  });
});
