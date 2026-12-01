import { Euler, Quaternion, Vector3, type PerspectiveCamera } from "three";
import type { Lens3d } from "../moves/index.ts";
import { degreesOf, EULER_ORDER_3D } from "../moves/math/space3d.ts";

/** Reads `camera`'s world pose, effective vertical FOV and aspect as a `Lens3d` for `project3d`. */
export function lensOf(camera: PerspectiveCamera): Lens3d {
  camera.updateWorldMatrix(true, false);
  const position = new Vector3();
  const quaternion = new Quaternion();
  camera.getWorldPosition(position);
  camera.getWorldQuaternion(quaternion);
  const euler = new Euler().setFromQuaternion(quaternion, EULER_ORDER_3D);
  return {
    x: position.x,
    y: position.y,
    z: position.z,
    rotate: degreesOf(euler.z),
    rotateX: degreesOf(euler.x),
    rotateY: degreesOf(euler.y),
    fov: camera.getEffectiveFOV(),
    aspect: camera.aspect,
  };
}
