import { describe, expect, it } from "vitest";
import {
  EULER_ORDER_3D,
  project3d,
  unproject3d,
  viewSize3d,
  type Lens3d,
} from "../../src/moves/index.ts";
import { matrixFromEuler3d } from "../../src/moves/math/space3d.ts";

describe("E35: 3D projection math (copied cases)", () => {
  it("owns the ZXY Euler order and matches the Rz * Rx * Ry matrix on [1, 0, 0]", () => {
    expect(EULER_ORDER_3D).toBe("ZXY");
    const matrix = matrixFromEuler3d({ rotate: 20, rotateX: 30, rotateY: 40 });
    expect(matrix[0]).toBeCloseTo(0.609923, 6);
    expect(matrix[3]).toBeCloseTo(0.564014, 6);
    expect(matrix[6]).toBeCloseTo(-0.55667, 6);
  });

  describe("unproject3d", () => {
    const stageSize = { width: 1280, height: 720 };
    const lens: Lens3d = {
      x: 3.69,
      y: 2.78,
      z: 7.91,
      rotate: 0,
      rotateX: -14,
      rotateY: 25,
      fov: 40,
    };

    it("inverts project3d at the same depth", () => {
      for (const point of [
        { x: 0, y: 0, z: 0 },
        { x: 1.2, y: -0.7, z: 2.5 },
        { x: -3, y: 2, z: -1 },
      ]) {
        const seen = project3d(point, lens, stageSize);
        const back = unproject3d({ x: seen.x, y: seen.y }, lens, stageSize, seen.depth);
        expect(back.x).toBeCloseTo(point.x, 9);
        expect(back.y).toBeCloseTo(point.y, 9);
        expect(back.z).toBeCloseTo(point.z, 9);
      }
    });

    it("refuses a depth at or behind the lens", () => {
      expect(() => unproject3d({ x: 0, y: 0 }, lens, stageSize, 0)).toThrow(RangeError);
    });
  });

  describe("viewSize3d", () => {
    it("matches the world span between unprojected viewport corners across FOVs, depths, and sizes", () => {
      for (const fov of [30, 36, 55]) {
        const lens: Lens3d = {
          x: 1.5,
          y: 1.6,
          z: 5.7,
          rotate: 0,
          rotateX: -12,
          rotateY: 15,
          fov,
        };
        for (const stageSize of [
          { width: 1440, height: 900 },
          { width: 390, height: 844 },
        ]) {
          for (const depth of [1.5, 5.2, 12]) {
            const size = viewSize3d(lens, stageSize, depth);
            const tl = unproject3d({ x: 0, y: 0 }, lens, stageSize, depth);
            const tr = unproject3d({ x: stageSize.width, y: 0 }, lens, stageSize, depth);
            const bl = unproject3d({ x: 0, y: stageSize.height }, lens, stageSize, depth);
            const unprojectedW = Math.hypot(tr.x - tl.x, tr.y - tl.y, tr.z - tl.z);
            const unprojectedH = Math.hypot(bl.x - tl.x, bl.y - tl.y, bl.z - tl.z);
            expect(size.width).toBeCloseTo(unprojectedW, 9);
            expect(size.height).toBeCloseTo(unprojectedH, 9);
            expect(size.unitsPerPx).toBeCloseTo(size.height / stageSize.height, 12);
            expect(size.unitsPerPx).toBeCloseTo(size.width / stageSize.width, 12);
          }
        }
      }
    });

    it("refuses invalid fov, depth, or stage size", () => {
      const lens: Lens3d = { x: 0, y: 0, z: 5, fov: 40 };
      const stageSize = { width: 1440, height: 900 };
      expect(() => viewSize3d({ ...lens, fov: 0 }, stageSize, 5)).toThrow(RangeError);
      expect(() => viewSize3d({ ...lens, fov: 180 }, stageSize, 5)).toThrow(RangeError);
      expect(() => viewSize3d(lens, stageSize, 0)).toThrow(RangeError);
      expect(() => viewSize3d(lens, stageSize, Number.POSITIVE_INFINITY)).toThrow(RangeError);
      expect(() => viewSize3d(lens, { width: 0, height: 900 }, 5)).toThrow(RangeError);
      expect(() => viewSize3d(lens, { width: 1440, height: -1 }, 5)).toThrow(RangeError);
    });

    it("uses lens.aspect when given, else stage.width / stage.height, and refuses bad aspect", () => {
      const stage = { width: 800, height: 800 };
      const base: Lens3d = { x: 0, y: 0, z: 5, fov: 50 };
      const wide: Lens3d = { ...base, aspect: 2 };
      const baseSize = viewSize3d(base, stage, 5);
      const wideSize = viewSize3d(wide, stage, 5);
      expect(wideSize.height).toBeCloseTo(baseSize.height, 9);
      expect(wideSize.width).toBeCloseTo(baseSize.height * 2, 9);

      const point = { x: 1.5, y: -0.5, z: 1 };
      const pBase = project3d(point, base, stage);
      const pWide = project3d(point, wide, stage);
      expect(pWide.y).toBeCloseTo(pBase.y, 9);
      expect(pWide.x - stage.width / 2).toBeCloseTo((pBase.x - stage.width / 2) / 2, 9);

      const back = unproject3d({ x: pWide.x, y: pWide.y }, wide, stage, pWide.depth);
      expect(back.x).toBeCloseTo(point.x, 9);
      expect(back.y).toBeCloseTo(point.y, 9);
      expect(back.z).toBeCloseTo(point.z, 9);

      expect(() => viewSize3d({ ...base, aspect: 0 }, stage, 5)).toThrow(RangeError);
      expect(() => viewSize3d({ ...base, aspect: -1 }, stage, 5)).toThrow(RangeError);
      expect(() => project3d(point, { ...base, aspect: Number.NaN }, stage)).toThrow(RangeError);
    });
  });
});
