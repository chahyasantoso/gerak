import { Euler, Group, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { EULER_ORDER_3D, project3d, seeded, unproject3d } from "../../src/moves/index.ts";
import { lensOf } from "../../src/three/index.ts";

describe("E35: lensOf(camera) agrees with Three.js projection", () => {
  it("matches Three.js projection within 1e-6 of the stage for random lenses and points, and unproject3d inverts it", () => {
    const rand = seeded(42);
    const range = (min: number, max: number) => min + (max - min) * rand();

    for (let i = 0; i < 20; i += 1) {
      const stage = { width: Math.round(range(320, 1600)), height: Math.round(range(240, 1000)) };
      const fov = range(25, 75);
      // Half the cases use stage aspect, half use a mismatched camera aspect.
      const aspect = i % 2 === 0 ? stage.width / stage.height : range(0.6, 2.6);
      const camera = new PerspectiveCamera(fov, aspect, 0.1, 1000);
      camera.zoom = i % 4 === 0 ? range(0.8, 1.5) : 1;
      camera.updateProjectionMatrix();

      // Place camera directly or inside a rotated/translated parent, without rendering.
      if (i % 3 === 0) {
        const rig = new Group();
        rig.position.set(range(-4, 4), range(-3, 3), range(-2, 6));
        rig.rotation.set(range(-0.5, 0.5), range(-0.8, 0.8), range(-0.3, 0.3), EULER_ORDER_3D);
        camera.position.set(range(-2, 2), range(-2, 2), range(2, 8));
        camera.rotation.set(range(-0.4, 0.4), range(-0.4, 0.4), range(-0.2, 0.2), EULER_ORDER_3D);
        rig.add(camera);
      } else {
        camera.position.set(range(-5, 5), range(-4, 4), range(3, 12));
        camera.quaternion.setFromEuler(
          new Euler(range(-0.6, 0.6), range(-1, 1), range(-0.4, 0.4), EULER_ORDER_3D),
        );
      }

      const lens = lensOf(camera);
      expect(lens.aspect).toBeCloseTo(aspect, 12);

      // Build Three.js world-space points in front of the camera.
      const forward = new Vector3(0, 0, -1).applyQuaternion(
        camera.getWorldQuaternion(
          new Vector3().lengthSq() >= 0 ? camera.quaternion.clone() : camera.quaternion,
        ),
      );
      const camPos = camera.getWorldPosition(new Vector3());

      for (let j = 0; j < 5; j += 1) {
        const depth = range(1.5, 15);
        const worldPoint = camPos
          .clone()
          .addScaledVector(forward, depth)
          .add(new Vector3(range(-2, 2), range(-2, 2), range(-1, 1)));

        const projected = project3d(
          { x: worldPoint.x, y: worldPoint.y, z: worldPoint.z },
          lens,
          stage,
        );
        if (!projected.visible) continue;

        const ndc = worldPoint.clone().project(camera);
        const threeX = ((ndc.x + 1) / 2) * stage.width;
        const threeY = ((1 - ndc.y) / 2) * stage.height;

        expect(Math.abs(projected.x - threeX)).toBeLessThan(1e-6 * stage.width);
        expect(Math.abs(projected.y - threeY)).toBeLessThan(1e-6 * stage.height);

        const back = unproject3d({ x: projected.x, y: projected.y }, lens, stage, projected.depth);
        expect(back.x).toBeCloseTo(worldPoint.x, 6);
        expect(back.y).toBeCloseTo(worldPoint.y, 6);
        expect(back.z).toBeCloseTo(worldPoint.z, 6);
      }
    }
  });
});
