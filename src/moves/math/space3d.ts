const EPSILON = 1e-9;

/** Three.js Euler order matching `Rz(rotate) * Rx(rotateX) * Ry(rotateY)`. */
export const EULER_ORDER_3D = "ZXY" as const;

export interface Point3d {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Stage3d {
  readonly width: number;
  readonly height: number;
}

/** A camera for `project3d`: world position, turn in degrees, and vertical field of view in degrees. */
export interface Lens3d {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly rotate?: number;
  readonly rotateX?: number;
  readonly rotateY?: number;
  readonly fov: number;
  readonly aspect?: number;
}

/** World-unit span and pixel scale across a stage at `depth` in front of a lens. */
export interface ViewSize3d {
  readonly width: number;
  readonly height: number;
  readonly unitsPerPx: number;
}

export interface Projected3d {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly visible: boolean;
}

type Euler3d = {
  readonly rotate: number;
  readonly rotateX: number;
  readonly rotateY: number;
};

type Matrix3 = readonly [number, number, number, number, number, number, number, number, number];

/** Degrees as radians, wrapped to one turn; a non-finite angle is 0. */
export function radiansOf(degrees: number): number {
  return Number.isFinite(degrees) ? ((degrees % 360) * Math.PI) / 180 : 0;
}

/** Radians as degrees. */
export function degreesOf(radians: number): number {
  return (radians * 180) / Math.PI;
}

/** Row-major 3x3 rotation matrix `Rz(rotate) * Rx(rotateX) * Ry(rotateY)`, in degrees. */
export function matrixFromEuler3d(euler: Euler3d): Matrix3 {
  const z = radiansOf(euler.rotate);
  const x = radiansOf(euler.rotateX);
  const y = radiansOf(euler.rotateY);
  const cz = Math.cos(z);
  const sz = Math.sin(z);
  const cx = Math.cos(x);
  const sx = Math.sin(x);
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  return [
    cz * cy - sz * sx * sy,
    -sz * cx,
    cz * sy + sz * sx * cy,
    sz * cy + cz * sx * sy,
    cz * cx,
    sz * sy - cz * sx * cy,
    -cx * sy,
    sx,
    cx * cy,
  ];
}

function focalAndAspect(
  who: string,
  lens: Lens3d,
  stage: Stage3d,
): { readonly focal: number; readonly aspect: number } {
  if (!(lens.fov > 0 && lens.fov < 180))
    throw new RangeError(`${who}: fov must be above 0 and below 180.`);
  if (!(stage.width > 0 && stage.height > 0))
    throw new RangeError(`${who}: the stage needs a size.`);
  const aspect = lens.aspect ?? stage.width / stage.height;
  if (!(aspect > 0) || !Number.isFinite(aspect))
    throw new RangeError(`${who}: aspect must be finite and above 0.`);
  return { focal: 1 / Math.tan((lens.fov * Math.PI) / 360), aspect };
}

/** Visible world-unit width, height, and units per CSS px at `depth` in front of `lens`. */
export function viewSize3d(lens: Lens3d, stage: Stage3d, depth: number): ViewSize3d {
  const { focal, aspect } = focalAndAspect("viewSize3d", lens, stage);
  if (!(depth > EPSILON) || !Number.isFinite(depth))
    throw new RangeError("viewSize3d: depth must be in front of the lens.");
  const height = (2 * depth) / focal;
  const width = height * aspect;
  return { width, height, unitsPerPx: height / stage.height };
}

/** Where a world point lands on `stage`, in px from its top left; `visible` is false behind `lens`. */
export function project3d(point: Point3d, lens: Lens3d, stage: Stage3d): Projected3d {
  if (![point.x, point.y, point.z].every(Number.isFinite))
    throw new RangeError("project3d: the point must be finite.");
  const { focal, aspect } = focalAndAspect("project3d", lens, stage);
  const turn = matrixFromEuler3d({
    rotate: lens.rotate ?? 0,
    rotateX: lens.rotateX ?? 0,
    rotateY: lens.rotateY ?? 0,
  });
  const dx = point.x - (lens.x ?? 0);
  const dy = point.y - (lens.y ?? 0);
  const dz = point.z - (lens.z ?? 0);
  const right = turn[0] * dx + turn[3] * dy + turn[6] * dz;
  const up = turn[1] * dx + turn[4] * dy + turn[7] * dz;
  const depth = -(turn[2] * dx + turn[5] * dy + turn[8] * dz);
  const across = depth > EPSILON ? (right * focal) / (aspect * depth) : 0;
  const down = depth > EPSILON ? (up * focal) / depth : 0;
  return {
    x: ((across + 1) / 2) * stage.width + 0,
    y: ((1 - down) / 2) * stage.height + 0,
    depth,
    visible: depth > EPSILON,
  };
}

/** The world point that `project3d` draws at `point` on `stage`, `depth` along the view from `lens`. */
export function unproject3d(
  point: { readonly x: number; readonly y: number },
  lens: Lens3d,
  stage: Stage3d,
  depth: number,
): Point3d {
  const { focal, aspect } = focalAndAspect("unproject3d", lens, stage);
  if (!(depth > EPSILON) || !Number.isFinite(depth))
    throw new RangeError("unproject3d: depth must be in front of the lens.");
  const turn = matrixFromEuler3d({
    rotate: lens.rotate ?? 0,
    rotateX: lens.rotateX ?? 0,
    rotateY: lens.rotateY ?? 0,
  });
  const across = (point.x / stage.width) * 2 - 1;
  const down = 1 - (point.y / stage.height) * 2;
  const right = (across * aspect * depth) / focal;
  const up = (down * depth) / focal;
  const back = -depth;
  return {
    x: (lens.x ?? 0) + turn[0] * right + turn[1] * up + turn[2] * back,
    y: (lens.y ?? 0) + turn[3] * right + turn[4] * up + turn[5] * back,
    z: (lens.z ?? 0) + turn[6] * right + turn[7] * up + turn[8] * back,
  };
}
