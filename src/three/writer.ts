import { HIDDEN_OPACITY } from "../core/reader.ts";
import {
  Box3,
  Euler,
  Object3D,
  Quaternion,
  Vector3,
  type InstancedMesh,
  type Line,
  type Material,
  type Mesh,
  type PerspectiveCamera,
  type Points,
  type SkinnedMesh,
  type Sprite,
} from "three";
import { registerReader, type Pose, type ReaderEntry, type Writer } from "../core/index.ts";
import { createNodeTracker, finiteOr } from "../core/writer-state.ts";
import { clamp, project3d, type Lens3d } from "../moves/index.ts";
import { EULER_ORDER_3D, radiansOf } from "../moves/math/space3d.ts";
import { lensOf } from "./lens.ts";

export interface ThreeView {
  readonly camera: PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
}

export interface ThreeWriterOptions {
  readonly render: () => void;
  readonly view?: ThreeView;
  readonly custom?: Readonly<Record<string, ThreePropertyWriter>>;
}

/** Writes one custom pose key's finite value onto an object. */
export type ThreePropertyWriter = (object: Object3D, value: number) => void;

export type ThreeWriter = Writer<Object3D> & {
  /** Registers or replaces custom pose key writers for subsequent writes. */
  addCustom(writers: Readonly<Record<string, ThreePropertyWriter>>): void;
};

interface CustomRecord {
  readonly first: number;
  last: number;
  carried: boolean;
  writer: ThreePropertyWriter;
}

interface ClonedMaterial {
  readonly clone: Material;
  readonly baseOpacity: number;
  readonly baseTransparent: boolean;
}

interface MeshRecord {
  readonly original: Material | Material[];
  readonly assigned: Material | Material[];
  readonly entries: readonly ClonedMaterial[];
}

interface ObjectState {
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  readonly scale: Vector3;
  readonly meshes: Map<Mesh, MeshRecord>;
  readonly customs: Map<string, CustomRecord>;
  shows: boolean;
  hidden: boolean;
  foundVisible: boolean;
  opacity: number;
  pose: Pose;
}

function hasFlag(value: object, flag: string): boolean {
  return Reflect.get(value, flag) === true;
}

function isSkinnedMesh(node: Object3D): node is SkinnedMesh {
  return hasFlag(node, "isSkinnedMesh");
}

function isInstancedMesh(node: Object3D): node is InstancedMesh {
  return hasFlag(node, "isInstancedMesh");
}

function isMesh(node: Object3D): node is Mesh {
  return hasFlag(node, "isMesh");
}

function isPoints(node: Object3D): node is Points {
  return hasFlag(node, "isPoints");
}

function isLine(node: Object3D): node is Line {
  return hasFlag(node, "isLine");
}

function isSprite(node: Object3D): node is Sprite {
  return hasFlag(node, "isSprite");
}

function isMaterial(value: unknown): value is Material {
  return typeof value === "object" && value !== null && hasFlag(value, "isMaterial");
}

interface ScreenRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** The canvas-px rect of a world box's corners in front of the camera, or `undefined` when none is. */
function projectedRect(
  box: Box3,
  lens: Lens3d,
  stage: { readonly width: number; readonly height: number },
): ScreenRect | undefined {
  if (box.isEmpty()) return undefined;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const c = project3d({ x, y, z }, lens, stage);
        if (!c.visible) continue;
        minX = Math.min(minX, c.x);
        maxX = Math.max(maxX, c.x);
        minY = Math.min(minY, c.y);
        maxY = Math.max(maxY, c.y);
      }
  return minX <= maxX && minY <= maxY ? { minX, maxX, minY, maxY } : undefined;
}

/** Sets `out` to the world box of the node's own geometry, without its children; false when it draws none. */
export function ownBox(node: Object3D, out: Box3): boolean {
  if (isSkinnedMesh(node) || isInstancedMesh(node)) {
    if (node.boundingBox === null) node.computeBoundingBox();
    if (node.boundingBox === null) return false;
    out.copy(node.boundingBox);
  } else if (isMesh(node) || isPoints(node) || isLine(node) || isSprite(node)) {
    const geometry = node.geometry;
    if (geometry.boundingBox === null) geometry.computeBoundingBox();
    if (geometry.boundingBox === null) return false;
    out.copy(geometry.boundingBox);
  } else return false;
  out.applyMatrix4(node.matrixWorld);
  return !out.isEmpty();
}

function disposeRecord(record: MeshRecord): void {
  for (const entry of record.entries) entry.clone.dispose();
}

function isReplaced(mesh: Mesh, record: MeshRecord): boolean {
  if (mesh.material !== record.assigned) return true;
  if (Array.isArray(record.assigned) && Array.isArray(mesh.material)) {
    if (mesh.material.length !== record.entries.length) return true;
    const current = mesh.material;
    if (record.entries.some((entry, i) => current[i] !== entry.clone)) return true;
  }
  return false;
}

function cloneOf(material: Material): ClonedMaterial {
  return {
    clone: material.clone(),
    baseOpacity: material.opacity,
    baseTransparent: material.transparent,
  };
}

function captureMesh(mesh: Mesh): MeshRecord | undefined {
  const current = mesh.material;
  if (Array.isArray(current)) {
    const entries = current.map(cloneOf);
    const clones = entries.map((entry) => entry.clone);
    mesh.material = clones;
    return { original: current, assigned: clones, entries };
  }
  if (isMaterial(current)) {
    const entry = cloneOf(current);
    mesh.material = entry.clone;
    return { original: current, assigned: entry.clone, entries: [entry] };
  }
  return undefined;
}

function applyOpacity(record: MeshRecord, u: number): void {
  for (const entry of record.entries) {
    entry.clone.opacity = entry.baseOpacity * u;
    const nextTransparent = entry.baseTransparent || u < 1;
    if (entry.clone.transparent !== nextTransparent) {
      entry.clone.transparent = nextTransparent;
      entry.clone.needsUpdate = true;
    }
  }
}

/** Ends the writer's hide: puts back the `visible` it found, unless the page showed the object since. */
function showAgain(object: Object3D, state: ObjectState): void {
  if (!state.hidden) return;
  state.hidden = false;
  if (!object.visible) object.visible = state.foundVisible;
}

/** A writer for Three.js `Object3D`s: offsets from captured rest, clones materials for opacity,
 * removes on detach, and calls `render()` once per dirty flush. */
export function createThreeWriter(options: ThreeWriterOptions): ThreeWriter {
  const customs = new Map<string, ThreePropertyWriter>(
    options.custom === undefined ? undefined : Object.entries(options.custom),
  );
  const states = new WeakMap<Object3D, ObjectState>();
  const owners = new WeakMap<Mesh, ObjectState>();
  const scratchEuler = new Euler(0, 0, 0, EULER_ORDER_3D);
  const scratchQuat = new Quaternion();
  const written = options.view !== undefined ? new Set<Object3D>() : undefined;
  const tracker = createNodeTracker<Object3D, Object3D>();
  let unregister: (() => void) | undefined;
  let dirty = false;
  let disposed = false;

  if (options.view !== undefined && written !== undefined) {
    const { view } = options;
    const world = new Vector3();
    const box = new Box3();
    const scratchBox = new Box3();
    unregister = registerReader((names) => {
      const wanted = new Set(names);
      const out: Record<string, ReaderEntry> = {};
      const rect = view.canvas.getBoundingClientRect();
      const hasSize = rect.width > 0 && rect.height > 0;
      const lens = hasSize ? lensOf(view.camera) : undefined;
      for (const object of written) {
        if (object.name === "" || !wanted.has(object.name)) continue;
        const key = `${object.name}#${tracker.labelOf(object) ?? 0}`;
        const state = states.get(object);
        const opacity = state?.opacity ?? 1;
        const pose = { ...state?.pose };
        const surface = view.canvas;
        const cutCount = tracker.cuts(object);
        if (!hasSize || lens === undefined) {
          out[key] = {
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            opacity,
            hidden: true,
            pose,
            surface,
            cuts: cutCount,
          };
          continue;
        }
        let chainHidden = false;
        for (let node: Object3D | null = object; node !== null; node = node.parent) {
          if (!node.visible) {
            chainHidden = true;
            break;
          }
        }
        object.updateWorldMatrix(true, true);
        object.getWorldPosition(world);
        const stage = { width: rect.width, height: rect.height };
        const p = project3d({ x: world.x, y: world.y, z: world.z }, lens, stage);
        const whole = projectedRect(box.setFromObject(object), lens, stage);
        box.makeEmpty();
        if (!chainHidden)
          object.traverseVisible((node) => {
            if (ownBox(node, scratchBox)) box.union(scratchBox);
          });
        const drawn = projectedRect(box, lens, stage);
        const shows = state?.shows ?? true;
        const inView =
          whole !== undefined &&
          rect.left + whole.minX < Math.min(rect.right, window.innerWidth) &&
          rect.left + whole.maxX > Math.max(rect.left, 0) &&
          rect.top + whole.minY < Math.min(rect.bottom, window.innerHeight) &&
          rect.top + whole.maxY > Math.max(rect.top, 0);
        const differs =
          shows && chainHidden && inView ? "visible is false on it or an ancestor" : undefined;
        const centre =
          drawn === undefined
            ? { x: p.x, y: p.y }
            : { x: (drawn.minX + drawn.maxX) / 2, y: (drawn.minY + drawn.maxY) / 2 };
        out[key] = {
          x: rect.left + centre.x,
          y: rect.top + centre.y,
          width: drawn === undefined ? 0 : drawn.maxX - drawn.minX,
          height: drawn === undefined ? 0 : drawn.maxY - drawn.minY,
          opacity,
          hidden: chainHidden || drawn === undefined || !p.visible || opacity < HIDDEN_OPACITY,
          pose,
          surface,
          cuts: cutCount,
          ...(differs === undefined ? {} : { differs }),
        };
      }
      return out;
    });
  }

  const collectMeshes = (root: Object3D, out: Mesh[]): void => {
    const visit = (node: Object3D): void => {
      if (node !== root && states.has(node)) return;
      if (isMesh(node)) out.push(node);
      for (const child of node.children) visit(child);
    };
    visit(root);
  };

  /** Gives a mesh back from the object that faded it: its own material returns and the clone goes. */
  const release = (mesh: Mesh): void => {
    const owner = owners.get(mesh);
    owners.delete(mesh);
    const record = owner?.meshes.get(mesh);
    if (owner === undefined || record === undefined) return;
    if (!isReplaced(mesh, record)) mesh.material = record.original;
    disposeRecord(record);
    owner.meshes.delete(mesh);
  };

  const insertAt = (parent: Object3D, child: Object3D, index: number): void => {
    parent.add(child);
    const end = parent.children.length - 1;
    if (index >= 0 && index < end) {
      parent.children.splice(end, 1);
      parent.children.splice(index, 0, child);
    }
  };

  return {
    write: (object: Object3D, pose: Pose) => {
      if (disposed) throw new Error("gerak: write after dispose");
      const placeholder = tracker.take(object);
      if (placeholder !== undefined && placeholder.parent !== null) {
        const parent = placeholder.parent;
        const index = parent.children.indexOf(placeholder);
        placeholder.removeFromParent();
        insertAt(parent, object, index);
      }
      let state = states.get(object);
      if (state === undefined) {
        state = {
          position: object.position.clone(),
          quaternion: object.quaternion.clone(),
          scale: object.scale.clone(),
          meshes: new Map(),
          customs: new Map(),
          shows: true,
          hidden: false,
          foundVisible: true,
          opacity: 1,
          pose: {},
        };
        states.set(object, state);
        const own: Mesh[] = [];
        collectMeshes(object, own);
        for (const mesh of own) release(mesh);
      }

      state.pose = { ...pose };
      if (customs.size > 0) {
        let stripped: Pose | undefined;
        for (const name of customs.keys()) {
          if (!Object.hasOwn(pose, name)) continue;
          stripped ??= { ...pose };
          delete stripped[name];
        }
        if (stripped !== undefined) pose = stripped;
      }
      state.shows = pose.opacity === undefined || pose.opacity > 0;
      const x = finiteOr(pose.x, 0);
      const y = finiteOr(pose.y, 0);
      const z = finiteOr(pose.z, 0);
      object.position.set(state.position.x + x, state.position.y + y, state.position.z + z);

      const rx = radiansOf(finiteOr(pose.rotateX, 0));
      const ry = radiansOf(finiteOr(pose.rotateY, 0));
      const rz = radiansOf(finiteOr(pose.rotate, 0));
      if (rx === 0 && ry === 0 && rz === 0) {
        object.quaternion.copy(state.quaternion);
      } else {
        scratchEuler.set(rx, ry, rz, EULER_ORDER_3D);
        scratchQuat.setFromEuler(scratchEuler);
        object.quaternion.copy(state.quaternion).multiply(scratchQuat);
      }

      const s = finiteOr(pose.scale, 1);
      const sx = finiteOr(pose.scaleX, 1);
      const sy = finiteOr(pose.scaleY, 1);
      const sz = finiteOr(pose.scaleZ, 1);
      object.scale.set(state.scale.x * s * sx, state.scale.y * s * sy, state.scale.z * s * sz);

      const opacity = pose.opacity;
      const u = opacity !== undefined && Number.isFinite(opacity) ? clamp(opacity, 0, 1) : 1;
      state.opacity = u;
      if (u < 1) {
        const meshes: Mesh[] = [];
        collectMeshes(object, meshes);
        for (const mesh of meshes) {
          let record = state.meshes.get(mesh);
          if (record !== undefined && isReplaced(mesh, record)) {
            release(mesh);
            record = undefined;
          }
          if (record === undefined) {
            record = captureMesh(mesh);
            if (record !== undefined) {
              state.meshes.set(mesh, record);
              owners.set(mesh, state);
            }
          }
          if (record !== undefined) applyOpacity(record, u);
        }
      } else {
        for (const [mesh, record] of state.meshes) {
          if (isReplaced(mesh, record)) release(mesh);
          else applyOpacity(record, 1);
        }
      }
      if (u === 0) {
        if (!state.hidden) {
          state.foundVisible = object.visible;
          state.hidden = true;
          object.visible = false;
        }
      } else showAgain(object, state);

      for (const [name, fn] of customs) {
        const value = state.pose[name];
        const record = state.customs.get(name);
        if (value === undefined) {
          if (record !== undefined && record.carried) {
            fn(object, record.first);
            record.carried = false;
            record.last = record.first;
            record.writer = fn;
          }
        } else if (Number.isFinite(value)) {
          if (record === undefined) {
            fn(object, value);
            state.customs.set(name, { first: value, last: value, carried: true, writer: fn });
          } else {
            if (record.last !== value || record.writer !== fn) fn(object, value);
            record.carried = true;
            record.last = value;
            record.writer = fn;
          }
        }
      }

      if (written !== undefined) {
        written.add(object);
        tracker.label(object);
      }
      dirty = true;
    },

    cut: (object: Object3D) => {
      if (disposed) return;
      tracker.cut(object);
    },

    detach: (object: Object3D, detachOptions) => {
      if (disposed) return;
      if (detachOptions?.keep) {
        if (tracker.hasKept(object)) return;
        if (written !== undefined) written.delete(object);
        if (object.parent !== null) {
          const parent = object.parent;
          const index = parent.children.indexOf(object);
          object.removeFromParent();
          const placeholder = new Object3D();
          insertAt(parent, placeholder, index);
          tracker.keep(object, placeholder);
        }
        dirty = true;
        return;
      }
      const placeholder = tracker.take(object);
      if (placeholder !== undefined) placeholder.removeFromParent();
      tracker.forget(object);
      if (written !== undefined) written.delete(object);
      const state = states.get(object);
      if (state !== undefined) {
        showAgain(object, state);
        for (const mesh of [...state.meshes.keys()]) release(mesh);
        states.delete(object);
      }
      object.removeFromParent();
      dirty = true;
    },

    addCustom: (writers) => {
      if (disposed) throw new Error("gerak: addCustom after dispose");
      for (const name in writers) {
        if (!Object.hasOwn(writers, name)) continue;
        const writer = writers[name];
        if (writer !== undefined) customs.set(name, writer);
      }
    },

    flush: () => {
      if (disposed || !dirty) return;
      dirty = false;
      options.render();
    },

    dispose: () => {
      if (disposed) return;
      for (const [object, placeholder] of tracker.kept()) {
        placeholder.removeFromParent();
        const state = states.get(object);
        if (state !== undefined) {
          showAgain(object, state);
          for (const mesh of [...state.meshes.keys()]) release(mesh);
          states.delete(object);
        }
      }
      tracker.clear();
      unregister?.();
      written?.clear();
      disposed = true;
    },
  };
}
