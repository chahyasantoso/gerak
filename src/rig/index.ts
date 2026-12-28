import type { Element, Engine, Pose } from "../core/index.ts";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/** One joint in a 2D chain: its name, optional parent joint name, length and rest angle in degrees. */
export interface Joint {
  readonly name: string;
  readonly parent?: string;
  readonly length: number;
  readonly rest: number;
}

/** Two-bone inverse kinematics solving `upper` and `lower` toward a point or an element's pose. */
export interface TwoBoneIk<N> {
  readonly upper: string;
  readonly lower: string;
  readonly target: { readonly x: number; readonly y: number } | Element<N>;
  readonly bend: "cw" | "ccw";
}

/** Joint chain definition and optional two-bone IK solver for `rig`. */
export interface RigSpec<N> {
  readonly joints: readonly Joint[];
  readonly ik?: TwoBoneIk<N>;
}

function isElement<N>(
  target: { readonly x: number; readonly y: number } | Element<N>,
): target is Element<N> {
  return typeof Reflect.get(target, "run") === "function";
}

function clampUnit(n: number): number {
  return n < -1 ? -1 : n > 1 ? 1 : n;
}

function originOf(
  driverPose: Pose,
  parentPose: Pose | undefined,
): { readonly x: number; readonly y: number; readonly deg: number } {
  const source = parentPose ?? driverPose;
  return { x: source.x ?? 0, y: source.y ?? 0, deg: source.rotate ?? 0 };
}

function targetOf(
  targetPose: Pose | undefined,
  targetPoint: { readonly x: number; readonly y: number } | undefined,
): { readonly x: number; readonly y: number } {
  const source = targetPose ?? targetPoint;
  return { x: source?.x ?? 0, y: source?.y ?? 0 };
}

function jointPose(x: number, y: number, length: number, rad: number, rotate: number): Pose {
  return { x: x + length * Math.cos(rad), y: y + length * Math.sin(rad), rotate };
}

/**
 * Builds a 2D joint chain of derived elements driven by `driver`, optionally solving two chained
 * joints with two-bone IK from rest each frame.
 */
export function rig<N>(
  engine: Engine<N>,
  driver: Element<N>,
  spec: RigSpec<N>,
  nodeOf: (joint: string) => N,
): Readonly<Record<string, Element<N>>> {
  const byName = new Map<string, Joint>();
  for (const joint of spec.joints) {
    if (byName.has(joint.name)) throw new RangeError(`rig: duplicate joint "${joint.name}"`);
    if (joint.parent !== undefined && !byName.has(joint.parent))
      throw new RangeError(
        `rig: joint "${joint.name}" references unknown or later parent "${joint.parent}"`,
      );
    if (!Number.isFinite(joint.length) || joint.length < 0)
      throw new RangeError(
        `rig: joint "${joint.name}" length must be finite and at least 0, got ${joint.length}`,
      );
    if (!Number.isFinite(joint.rest))
      throw new RangeError(`rig: joint "${joint.name}" rest must be finite, got ${joint.rest}`);
    byName.set(joint.name, joint);
  }

  const ik = spec.ik;
  let upperLength = 0;
  let lowerLength = 0;
  if (ik !== undefined) {
    const upper = byName.get(ik.upper);
    const lower = byName.get(ik.lower);
    if (upper === undefined) throw new RangeError(`rig: unknown IK upper joint "${ik.upper}"`);
    if (lower === undefined) throw new RangeError(`rig: unknown IK lower joint "${ik.lower}"`);
    if (lower.parent !== ik.upper)
      throw new RangeError(
        `rig: IK lower joint "${ik.lower}" must have "${ik.upper}" as its parent`,
      );
    upperLength = upper.length;
    lowerLength = lower.length;
  }

  const targetEl = ik !== undefined && isElement(ik.target) ? ik.target : undefined;
  const targetPoint = ik !== undefined && !isElement(ik.target) ? ik.target : undefined;

  const elements: Record<string, Element<N>> = {};
  for (const joint of spec.joints) {
    const parentEl = joint.parent === undefined ? undefined : elements[joint.parent];
    if (ik !== undefined && joint.name === ik.upper) {
      const inputs: Element<N>[] = [driver];
      if (parentEl !== undefined) inputs.push(parentEl);
      if (targetEl !== undefined) inputs.push(targetEl);
      const l1 = upperLength;
      const l2 = lowerLength;
      const bend = ik.bend;
      elements[joint.name] = engine.derive(nodeOf(joint.name), inputs, (...poses: Pose[]): Pose => {
        const origin = originOf(
          poses[0] ?? {},
          parentEl !== undefined ? (poses[1] ?? {}) : undefined,
        );
        const target = targetOf(
          targetEl !== undefined ? (poses[parentEl !== undefined ? 2 : 1] ?? {}) : undefined,
          targetPoint,
        );
        const dx = target.x - origin.x;
        const dy = target.y - origin.y;
        const d = Math.hypot(dx, dy);
        const base = d === 0 ? (origin.deg + joint.rest) * DEG_TO_RAD : Math.atan2(dy, dx);
        let theta = base;
        if (Math.abs(l1 - l2) < d && d < l1 + l2) {
          const a = Math.acos(clampUnit((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
          theta = bend === "cw" ? base - a : base + a;
        }
        return jointPose(origin.x, origin.y, l1, theta, theta * RAD_TO_DEG);
      });
    } else if (ik !== undefined && joint.name === ik.lower && parentEl !== undefined) {
      const inputs: Element<N>[] =
        targetEl !== undefined ? [driver, parentEl, targetEl] : [driver, parentEl];
      const l1 = upperLength;
      const l2 = lowerLength;
      elements[joint.name] = engine.derive(nodeOf(joint.name), inputs, (...poses: Pose[]): Pose => {
        const upperPose = poses[1] ?? {};
        const target = targetOf(targetEl !== undefined ? (poses[2] ?? {}) : undefined, targetPoint);
        const ex = upperPose.x ?? 0;
        const ey = upperPose.y ?? 0;
        const upperRad = (upperPose.rotate ?? 0) * DEG_TO_RAD;
        const sx = ex - l1 * Math.cos(upperRad);
        const sy = ey - l1 * Math.sin(upperRad);
        const dx = target.x - sx;
        const dy = target.y - sy;
        const d = Math.hypot(dx, dy);
        const theta =
          Math.abs(l1 - l2) < d && d < l1 + l2
            ? Math.atan2(target.y - ey, target.x - ex)
            : d === 0
              ? upperRad
              : Math.atan2(dy, dx);
        return jointPose(ex, ey, l2, theta, theta * RAD_TO_DEG);
      });
    } else {
      const inputs: Element<N>[] = parentEl === undefined ? [driver] : [driver, parentEl];
      elements[joint.name] = engine.derive(nodeOf(joint.name), inputs, (...poses: Pose[]): Pose => {
        const driverPose = poses[0] ?? {};
        const origin = originOf(driverPose, parentEl !== undefined ? (poses[1] ?? {}) : undefined);
        const deg = origin.deg + joint.rest + (driverPose[joint.name] ?? 0);
        return jointPose(origin.x, origin.y, joint.length, deg * DEG_TO_RAD, deg);
      });
    }
  }
  return elements;
}
