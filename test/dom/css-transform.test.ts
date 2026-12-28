import { describe, expect, it } from "vitest";
import { cssTransform } from "../../src/dom/index.ts";
import { EULER_ORDER_3D } from "../../src/moves/math/space3d.ts";

describe("cssTransform", () => {
  it("orders translate, rotate, then the scales, and leaves out what the pose does not carry", () => {
    expect(cssTransform({ scaleY: 0.5, rotate: 15, x: 4, scale: 2, scaleX: 3 })).toBe(
      "translate(4px, 0px) rotate(15deg) scale(2) scaleX(3) scaleY(0.5)",
    );
    expect(cssTransform({ y: -2 })).toBe("translate(0px, -2px)");
    expect(cssTransform({ opacity: 0.5, glow: 1 })).toBe("");
  });

  it("E43: writes perspective, translate3d for depth, EULER_ORDER_3D turns, then scales", () => {
    expect(
      cssTransform({
        scaleY: 0.5,
        rotateY: -30,
        depth: 40,
        scaleX: 3,
        rotateX: 20,
        perspective: 800,
        y: -8,
        scale: 2,
        rotate: 15,
        x: 12,
      }),
    ).toBe(
      "perspective(800px) translate3d(12px, -8px, 40px) rotate(15deg) rotateX(20deg) rotateY(-30deg) scale(2) scaleX(3) scaleY(0.5)",
    );
  });

  it("E43: uses translate3d only when depth is carried and emits each part only when carried", () => {
    expect(cssTransform({ depth: 40 })).toBe("translate3d(0px, 0px, 40px)");
    expect(cssTransform({ x: 10, depth: 0 })).toBe("translate3d(10px, 0px, 0px)");
    expect(cssTransform({ x: 10, y: 20 })).toBe("translate(10px, 20px)");
    expect(cssTransform({ perspective: 600 })).toBe("perspective(600px)");
    expect(cssTransform({ rotateX: 12 })).toBe("rotateX(12deg)");
    expect(cssTransform({ rotateY: -18 })).toBe("rotateY(-18deg)");
  });

  it("E43: leaves out perspective at 0, negative, NaN and Infinity", () => {
    expect(cssTransform({ perspective: 0, rotateY: 10 })).toBe("rotateY(10deg)");
    expect(cssTransform({ perspective: -500, rotateY: 10 })).toBe("rotateY(10deg)");
    expect(cssTransform({ perspective: Number.NaN, rotateY: 10 })).toBe("rotateY(10deg)");
    expect(cssTransform({ perspective: Number.POSITIVE_INFINITY, rotateY: 10 })).toBe(
      "rotateY(10deg)",
    );
    expect(cssTransform({ perspective: Number.NEGATIVE_INFINITY })).toBe("");
  });

  it("E43: orders turns to match EULER_ORDER_3D", () => {
    const expected = [...EULER_ORDER_3D]
      .map((axis) => {
        switch (axis) {
          case "X":
            return "rotateX(20deg)";
          case "Y":
            return "rotateY(30deg)";
          case "Z":
            return "rotate(10deg)";
          default:
            return "";
        }
      })
      .join(" ");
    expect(cssTransform({ rotateY: 30, rotateX: 20, rotate: 10 })).toBe(expected);
  });

  it("E129: handles empty poses and single-part combinations without extra spaces", () => {
    expect(cssTransform({})).toBe("");
    expect(cssTransform({ x: 5 })).toBe("translate(5px, 0px)");
    expect(cssTransform({ scale: 1.5 })).toBe("scale(1.5)");
    expect(cssTransform({ scaleX: 2 })).toBe("scaleX(2)");
    expect(cssTransform({ scaleY: 0.25 })).toBe("scaleY(0.25)");
    expect(cssTransform({ perspective: 500, rotate: 30 })).toBe("perspective(500px) rotate(30deg)");
    expect(cssTransform({ perspective: 500, scaleY: 0.5 })).toBe("perspective(500px) scaleY(0.5)");
    expect(cssTransform({ y: 6, depth: -10 })).toBe("translate3d(0px, 6px, -10px)");
    expect(cssTransform({ rotate: 45, scale: 0.8 })).toBe("rotate(45deg) scale(0.8)");
  });
});
