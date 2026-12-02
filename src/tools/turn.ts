import type { Pose } from "../core/index.ts";

/** Unit quaternion `w + xi + yj + zk`. */
export interface Quaternion {
  readonly w: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function radiansOf(degrees: number): number {
  return Number.isFinite(degrees) ? ((degrees % 360) * Math.PI) / 180 : 0;
}

/** Unit quaternion of a Z-X-Y Euler triple (`rotate`, `rotateX`, `rotateY` in degrees). */
export function quaternionFromEuler3d(pose: Pose): Quaternion {
  const z = radiansOf(pose["rotate"] ?? 0) / 2;
  const x = radiansOf(pose["rotateX"] ?? 0) / 2;
  const y = radiansOf(pose["rotateY"] ?? 0) / 2;
  const cz = Math.cos(z);
  const sz = Math.sin(z);
  const cx = Math.cos(x);
  const sx = Math.sin(x);
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const w = cz * cx;
  const i = cz * sx;
  const j = sz * sx;
  const k = sz * cx;
  return { w: w * cy - j * sy, x: i * cy - k * sy, y: w * sy + j * cy, z: k * cy + i * sy };
}

/** Degrees of the one rotation between two poses' turns, the short way round; missing keys count as 0. */
export function turnBetween(a: Pose, b: Pose): number {
  const qa = quaternionFromEuler3d(a);
  const qb = quaternionFromEuler3d(b);
  const dot = Math.min(1, Math.abs(qa.w * qb.w + qa.x * qb.x + qa.y * qb.y + qa.z * qb.z));
  return (2 * Math.acos(dot) * 180) / Math.PI;
}
