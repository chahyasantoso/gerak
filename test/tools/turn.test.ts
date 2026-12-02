import { describe, expect, it } from "vitest";
import { quaternionFromEuler3d, turnBetween } from "../../src/tools/turn.ts";

describe("E56: turnBetween and quaternionFromEuler3d", () => {
  it("produces unit quaternions in Z-X-Y order and defaults missing or non-finite keys to 0", () => {
    const id = quaternionFromEuler3d({});
    expect(id).toEqual({ w: 1, x: 0, y: 0, z: 0 });

    const q = quaternionFromEuler3d({ rotate: 20, rotateX: 30, rotateY: 40 });
    expect(Math.hypot(q.w, q.x, q.y, q.z)).toBeCloseTo(1, 12);

    const bad = quaternionFromEuler3d({ rotate: Number.NaN, rotateX: Number.POSITIVE_INFINITY });
    expect(bad).toEqual({ w: 1, x: 0, y: 0, z: 0 });
  });

  it("measures a turn across the 180-degree seam as the short step", () => {
    expect(turnBetween({ rotate: 179 }, { rotate: -179 })).toBeCloseTo(2, 10);
    expect(turnBetween({ rotate: 0 }, { rotate: 180 })).toBeCloseTo(180, 10);
    expect(turnBetween({ rotateY: 0 }, { rotateY: 200 })).toBeCloseTo(160, 10);
    expect(turnBetween({ rotateY: 0 }, { rotateY: 170, rotateX: 0 })).toBeCloseTo(170, 10);
  });

  it("treats two different Euler triples for the same 3D rotation as a 0-degree turn", () => {
    expect(
      turnBetween(
        { rotate: 10, rotateX: 20, rotateY: 30 },
        { rotate: 190, rotateX: 160, rotateY: 210 },
      ),
    ).toBeCloseTo(0, 10);
    expect(
      turnBetween(
        { rotate: 10, rotateX: 90, rotateY: 40 },
        { rotate: 50, rotateX: 90, rotateY: 0 },
      ),
    ).toBeCloseTo(0, 10);
  });

  it("counts missing keys as 0", () => {
    expect(turnBetween({}, { rotateX: 45 })).toBeCloseTo(45, 10);
    expect(turnBetween({ rotate: 90 }, {})).toBeCloseTo(90, 10);
  });
});
