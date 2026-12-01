import { Euler, Quaternion, Vector3, type PerspectiveCamera } from "three";
import { EULER_ORDER_3D, type Lens3d } from "../moves/index.ts";

const RAD_TO_DEG = 180 / Math.PI;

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
    rotate: euler.z * RAD_TO_DEG,
    rotateX: euler.x * RAD_TO_DEG,
    rotateY: euler.y * RAD_TO_DEG,
    fov: camera.getEffectiveFOV(),
    aspect: camera.aspect,
  };
}
