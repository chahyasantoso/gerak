import { describe, expect, it } from "vitest";
import { cssTransform } from "../../src/dom/index.ts";

describe("cssTransform", () => {
  it("orders translate, rotate, then the scales, and leaves out what the pose does not carry", () => {
    expect(cssTransform({ scaleY: 0.5, rotate: 15, x: 4, scale: 2, scaleX: 3 })).toBe(
      "translate(4px, 0px) rotate(15deg) scale(2) scaleX(3) scaleY(0.5)",
    );
    expect(cssTransform({ y: -2 })).toBe("translate(0px, -2px)");
    expect(cssTransform({ opacity: 0.5, glow: 1 })).toBe("");
  });
});
