import { readFileSync } from "node:fs";
import {
  Bone,
  Box3,
  BoxGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  Skeleton,
  SkinnedMesh,
  Sprite,
  SpriteMaterial,
  Uint16BufferAttribute,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { createEngine, createManualClock } from "../../src/core/index.ts";
import { EULER_ORDER_3D } from "../../src/moves/index.ts";
import { createThreeWriter } from "../../src/three/index.ts";
import { ownBox } from "../../src/three/writer.ts";

describe("E36: createThreeWriter", () => {
  it("captures rest on first write and leaves object at rest for an empty pose", () => {
    const clock = createManualClock(0);
    let renders = 0;
    const writer = createThreeWriter({ render: () => (renders += 1) });
    const engine = createEngine({ clock, writer });

    const obj = new Object3D();
    obj.position.set(1, 2, 3);
    obj.quaternion.setFromEuler(new Euler(0.2, -0.4, 0.6, EULER_ORDER_3D));
    obj.scale.set(2, 3, 4);
    obj.visible = true;

    const restQuat = obj.quaternion.clone();
    engine.element(obj, {});

    expect(obj.position.toArray()).toEqual([1, 2, 3]);
    expect(obj.quaternion.toArray()).toEqual(restQuat.toArray());
    expect(obj.scale.toArray()).toEqual([2, 3, 4]);
    expect(obj.visible).toBe(true);
    expect(renders).toBe(0);
    clock.step(16);
    expect(renders).toBe(1);
    clock.step(16);
    expect(renders).toBe(1);
  });

  it("applies position, ZXY rotation after rest, scale/scaleX/Y/Z, and returns dropped keys to rest", () => {
    const clock = createManualClock(0);
    const writer = createThreeWriter({ render: () => {} });
    const engine = createEngine({ clock, writer });

    const obj = new Object3D();
    obj.position.set(1, -2, 3);
    const restQuat = new Quaternion().setFromEuler(new Euler(0.3, 0.5, -0.2, EULER_ORDER_3D));
    obj.quaternion.copy(restQuat);
    obj.scale.set(2, 3, 4);

    const el = engine.element(obj, {});
    el.run(
      (t) =>
        t < 10
          ? {
              x: 4,
              y: 5,
              z: -6,
              rotate: 30,
              rotateX: 20,
              rotateY: -15,
              scale: 2,
              scaleX: 0.5,
              scaleY: 1.5,
              scaleZ: 0.25,
            }
          : { x: 10 },
      {},
    );
    clock.to(5);

    expect(obj.position.toArray()).toEqual([5, 3, -3]);
    const expectedQuat = restQuat
      .clone()
      .multiply(
        new Quaternion().setFromEuler(
          new Euler(
            (20 * Math.PI) / 180,
            (-15 * Math.PI) / 180,
            (30 * Math.PI) / 180,
            EULER_ORDER_3D,
          ),
        ),
      );
    expect(obj.quaternion.x).toBeCloseTo(expectedQuat.x, 9);
    expect(obj.quaternion.y).toBeCloseTo(expectedQuat.y, 9);
    expect(obj.quaternion.z).toBeCloseTo(expectedQuat.z, 9);
    expect(obj.quaternion.w).toBeCloseTo(expectedQuat.w, 9);
    expect(obj.scale.x).toBeCloseTo(2 * 2 * 0.5, 9);
    expect(obj.scale.y).toBeCloseTo(3 * 2 * 1.5, 9);
    expect(obj.scale.z).toBeCloseTo(4 * 2 * 0.25, 9);

    // At t = 15, the pose only carries x, dropping y, z, rotations, and scales back to rest.
    clock.to(15);
    expect(obj.position.toArray()).toEqual([11, -2, 3]);
    expect(obj.quaternion.toArray()).toEqual(restQuat.toArray());
    expect(obj.scale.toArray()).toEqual([2, 3, 4]);
  });

  it("clones and scales opacity on single and array materials, isolates shared materials, and restores when dropped", () => {
    const clock = createManualClock(0);
    const writer = createThreeWriter({ render: () => {} });
    const engine = createEngine({ clock, writer });

    const shared = new MeshBasicMaterial({ opacity: 0.8, transparent: false });
    const alreadyTransparent = new MeshBasicMaterial({ opacity: 0.5, transparent: true });
    const geom = new BoxGeometry();

    // Mesh A written before it is added to any scene, sharing `shared` with Mesh B.
    const meshA = new Mesh(geom, [shared, alreadyTransparent]);
    const meshB = new Mesh(geom, shared);

    const elA = engine.element(meshA, { opacity: 0.5 });

    // Shared material is untouched; meshB keeps it.
    expect(shared.opacity).toBeCloseTo(0.8, 9);
    expect(shared.transparent).toBe(false);
    expect(meshB.material).toBe(shared);

    // meshA got cloned array materials scaled by 0.5.
    expect(Array.isArray(meshA.material)).toBe(true);
    if (!Array.isArray(meshA.material)) throw new Error("expected material array");
    const [m0, m1] = meshA.material;
    expect(m0).not.toBe(shared);
    expect(m1).not.toBe(alreadyTransparent);
    expect(m0!.opacity).toBeCloseTo(0.4, 9);
    expect(m0!.transparent).toBe(true);
    expect(m1!.opacity).toBeCloseTo(0.25, 9);
    expect(m1!.transparent).toBe(true);
    expect(meshA.visible).toBe(true);

    // Clamping to 0 hides object; clamping above 1 caps at 1.
    elA.run((t) => (t < 10 ? { opacity: -0.5 } : t < 20 ? { opacity: 2 } : null), {});
    clock.to(5);
    expect(meshA.visible).toBe(false);
    expect(m0!.opacity).toBeCloseTo(0, 9);

    clock.to(15);
    expect(meshA.visible).toBe(true);
    expect(m0!.opacity).toBeCloseTo(0.8, 9);
    expect(m0!.transparent).toBe(false);
    expect(m1!.opacity).toBeCloseTo(0.5, 9);
    expect(m1!.transparent).toBe(true);

    // Dropping opacity restores captured opacity and transparent.
    elA.run(() => ({}), {});
    clock.to(25);
    expect(meshA.visible).toBe(true);
    expect(m0!.opacity).toBeCloseTo(0.8, 9);
    expect(m0!.transparent).toBe(false);
    expect(m1!.opacity).toBeCloseTo(0.5, 9);
    expect(m1!.transparent).toBe(true);
  });

  it("leaves a written descendant's own opacity alone and re-captures replaced materials", () => {
    const clock = createManualClock(0);
    const writer = createThreeWriter({ render: () => {} });
    const engine = createEngine({ clock, writer });

    const geom = new BoxGeometry();
    const parentMat = new MeshBasicMaterial({ opacity: 1 });
    const childMat = new MeshBasicMaterial({ opacity: 1 });
    const parent = new Group();
    const parentMesh = new Mesh(geom, parentMat);
    const childMesh = new Mesh(geom, childMat);
    parent.add(parentMesh, childMesh);

    const parentEl = engine.element(parent, {});
    engine.element(childMesh, { opacity: 0.9 });

    parentEl.run(() => ({ opacity: 0.25 }), {});
    clock.step(16);

    expect(parentMesh.material).not.toBe(parentMat);
    expect(parentMesh.material.opacity).toBeCloseTo(0.25, 9);
    expect(childMesh.material.opacity).toBeCloseTo(0.9, 9);

    // App replaces parentMesh's material; next write captures and scales the new one.
    const replacement = new MeshBasicMaterial({ opacity: 0.6 });
    parentMesh.material = replacement;
    parentEl.run(() => ({ opacity: 0.5 }), {});
    clock.step(16);

    expect(parentMesh.material).not.toBe(replacement);
    expect(replacement.opacity).toBeCloseTo(0.6, 9);
    expect(parentMesh.material.opacity).toBeCloseTo(0.3, 9);
  });

  it("gives a descendant written after its parent faded the material's own opacity as its base", () => {
    const clock = createManualClock(0);
    const writer = createThreeWriter({ render: () => {} });
    const engine = createEngine({ clock, writer });

    const parent = new Group();
    const childMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ opacity: 0.8 }));
    parent.add(childMesh);

    engine.element(parent, { opacity: 0.5 });
    expect(childMesh.material.opacity).toBeCloseTo(0.4, 9);

    engine.element(childMesh, { opacity: 1 });
    expect(childMesh.material.opacity).toBeCloseTo(0.8, 9);
  });

  it("gives a descendant's meshes back from a parent that faded them first", () => {
    const clock = createManualClock(0);
    const writer = createThreeWriter({ render: () => {} });
    const engine = createEngine({ clock, writer });

    const parent = new Group();
    const original = new MeshBasicMaterial({ opacity: 0.8 });
    const childMesh = new Mesh(new BoxGeometry(), original);
    parent.add(childMesh);

    const parentEl = engine.element(parent, { opacity: 0.5 });
    expect(childMesh.material.opacity).toBeCloseTo(0.4, 9);

    engine.element(childMesh, {});
    expect(childMesh.material).toBe(original);
    expect(original.opacity).toBeCloseTo(0.8, 9);

    parentEl.run(() => ({ opacity: 0.25 }), {});
    clock.step(16);
    expect(childMesh.material).toBe(original);
    expect(original.opacity).toBeCloseTo(0.8, 9);
  });

  it("flush renders once per dirty tick, never on idle ticks, and detach removes object and disposes clones", () => {
    const clock = createManualClock(0);
    const render = vi.fn();
    const writer = createThreeWriter({ render });
    const engine = createEngine({ clock, writer });

    const scene = new Scene();
    const mat = new MeshBasicMaterial({ opacity: 1 });
    const mesh = new Mesh(new BoxGeometry(), mat);
    scene.add(mesh);

    const el = engine.element(mesh, { opacity: 0.5 });
    const cloned = mesh.material;
    const disposeSpy = vi.spyOn(cloned, "dispose");

    clock.step(16);
    expect(render).toHaveBeenCalledTimes(1);

    // Idle tick: no render.
    clock.step(16);
    expect(render).toHaveBeenCalledTimes(1);

    el.remove();
    clock.step(16);
    expect(mesh.parent).toBeNull();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(2);

    // Idle after detach: no render.
    clock.step(16);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("without view, writing creates no globalThis.__gerakThree entry", () => {
    const before = Reflect.get(globalThis, "__gerakThree");
    const clock = createManualClock(0);
    const writer = createThreeWriter({ render: () => {} });
    const engine = createEngine({ clock, writer });
    const obj = new Object3D();
    obj.name = "cube";
    engine.element(obj, { x: 1 });
    clock.step(16);
    expect(Reflect.get(globalThis, "__gerakThree")).toBe(before);
  });
});

describe("E66: visible stays the page's", () => {
  const make = () => {
    const writer = createThreeWriter({ render: () => {} });
    const obj = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    return { writer, obj };
  };

  it("keeps a page's show after the first write under moving poses", () => {
    const { writer, obj } = make();
    obj.visible = false;
    writer.write(obj, {});
    obj.visible = true;
    writer.write(obj, { x: 1 });
    writer.write(obj, { x: 2 });
    expect(obj.visible).toBe(true);
  });

  it("keeps a page's hide under poses without opacity and with opacity 0.5", () => {
    const { writer, obj } = make();
    writer.write(obj, {});
    obj.visible = false;
    writer.write(obj, { x: 1 });
    writer.write(obj, { opacity: 0.5 });
    writer.write(obj, { opacity: 0.7 });
    expect(obj.visible).toBe(false);
  });

  it("hides at 0 and returns to the value found when back above 0", () => {
    const { writer, obj } = make();
    writer.write(obj, { opacity: 1 });
    writer.write(obj, { opacity: 0 });
    expect(obj.visible).toBe(false);
    writer.write(obj, { opacity: 0 });
    expect(obj.visible).toBe(false);
    writer.write(obj, { opacity: 0.5 });
    expect(obj.visible).toBe(true);
  });

  it("does not rewrite visible on writes that stay at 0", () => {
    const { writer, obj } = make();
    writer.write(obj, { opacity: 0 });
    obj.visible = true;
    writer.write(obj, { opacity: 0 });
    expect(obj.visible).toBe(true);
  });

  it("leaves visible false when the page had it false at the crossing", () => {
    const { writer, obj } = make();
    obj.visible = false;
    writer.write(obj, { opacity: 0 });
    writer.write(obj, { opacity: 0.5 });
    expect(obj.visible).toBe(false);
  });

  it("leaves visible true when the page showed it while the writer had it hidden", () => {
    const { writer, obj } = make();
    obj.visible = false;
    writer.write(obj, { opacity: 0 });
    obj.visible = true;
    writer.write(obj, { opacity: 0.5 });
    expect(obj.visible).toBe(true);
  });

  it("restores the found value when opacity is dropped while hidden", () => {
    const { writer, obj } = make();
    writer.write(obj, { opacity: 0 });
    expect(obj.visible).toBe(false);
    writer.write(obj, { x: 1 });
    expect(obj.visible).toBe(true);
  });
});

describe("E66: hide cycles and detach", () => {
  const make = () => ({
    writer: createThreeWriter({ render: () => {} }),
    obj: new Mesh(new BoxGeometry(), new MeshBasicMaterial()),
  });

  it("captures the found value again on each hide", () => {
    const { writer, obj } = make();
    writer.write(obj, { opacity: 0 });
    writer.write(obj, { opacity: 0.5 });
    expect(obj.visible).toBe(true);
    obj.visible = false;
    writer.write(obj, { opacity: 0 });
    writer.write(obj, { opacity: 0.5 });
    expect(obj.visible).toBe(false);
    obj.visible = true;
    writer.write(obj, { opacity: 0 });
    writer.write(obj, { opacity: 0.5 });
    expect(obj.visible).toBe(true);
  });

  it("puts back the found value on detach", () => {
    const { writer, obj } = make();
    writer.write(obj, { opacity: 0 });
    expect(obj.visible).toBe(false);
    writer.detach(obj);
    expect(obj.visible).toBe(true);
  });
});

describe("E83/E84: Three.js writer kept places and dispose", () => {
  it("E83: keeps sibling indices, rest offsets, and faded materials across keep-detach/write, and plain detach cleans up", () => {
    const writer = createThreeWriter({ render: () => {} });
    const group = new Group();
    const matA = new MeshBasicMaterial({ opacity: 1 });
    const a = new Mesh(new BoxGeometry(), matA);
    a.position.set(1, 0, 0);
    const b = new Object3D();
    b.position.set(2, 0, 0);
    const c = new Object3D();
    c.position.set(3, 0, 0);
    group.add(a, b, c);

    writer.write(a, { x: 10, opacity: 0.5 });
    writer.write(b, { x: 20 });
    writer.write(c, { x: 30 });
    const clonedA = a.material;
    expect(clonedA).not.toBe(matA);

    writer.detach(b, { keep: true });
    writer.detach(a, { keep: true });
    expect(group.children).toHaveLength(3);
    expect(group.children[0]).not.toBe(a);
    expect(group.children[1]).not.toBe(b);
    expect(group.children[2]).toBe(c);
    expect(a.parent).toBeNull();
    expect(b.parent).toBeNull();

    writer.write(b, { x: 20 });
    writer.write(a, { x: 10, opacity: 0.5 });
    expect(group.children).toEqual([a, b, c]);
    expect(a.position.x).toBe(11);
    expect(b.position.x).toBe(22);
    expect(a.material).toBe(clonedA);
    expect(a.material.opacity).toBeCloseTo(0.5, 9);

    // Plain detach of a kept object removes its placeholder.
    writer.detach(b, { keep: true });
    expect(group.children).toHaveLength(3);
    writer.detach(b);
    expect(group.children).toEqual([a, c]);

    // Plain detach of a never-kept object removes it.
    writer.detach(c);
    expect(group.children).toEqual([a]);
  });

  it("E84: dispose removes placeholders, restores kept object materials, is idempotent, and throws on write", () => {
    const render = vi.fn();
    const writer = createThreeWriter({ render });
    const group = new Group();
    const matA = new MeshBasicMaterial({ opacity: 1 });
    const a = new Mesh(new BoxGeometry(), matA);
    const matB = new MeshBasicMaterial({ opacity: 1 });
    const b = new Mesh(new BoxGeometry(), matB);
    group.add(a, b);

    writer.write(a, { opacity: 0.5 });
    writer.write(b, { opacity: 0.5 });
    const clonedA = a.material;
    const disposeSpyA = vi.spyOn(clonedA, "dispose");

    writer.detach(a, { keep: true });
    expect(group.children).toHaveLength(2);
    expect(group.children[0]).not.toBe(a);

    writer.dispose?.();
    writer.dispose?.();
    expect(group.children).toEqual([b]);
    expect(a.material).toBe(matA);
    expect(disposeSpyA).toHaveBeenCalledTimes(1);
    // Objects still in the scene stay as last drawn.
    expect(b.material).not.toBe(matB);

    expect(() => writer.write(b, { x: 1 })).toThrow("gerak: write after dispose");
    writer.cut?.(b);
    writer.detach(b);
    writer.flush?.();
    expect(render).not.toHaveBeenCalled();
  });
});

describe("E124: tree-shakeable Three.js guards and type-only imports", () => {
  it("computes ownBox for Mesh, InstancedMesh, SkinnedMesh, Points, Line, Sprite, and empty Object3D", () => {
    const out = new Box3();
    const geometry = new BoxGeometry(2, 4, 6);
    const material = new MeshBasicMaterial();

    const mesh = new Mesh(geometry, material);
    mesh.updateMatrixWorld(true);
    expect(ownBox(mesh, out)).toBe(true);
    expect(out.min.toArray()).toEqual([-1, -2, -3]);
    expect(out.max.toArray()).toEqual([1, 2, 3]);

    const instanced = new InstancedMesh(geometry, material, 2);
    instanced.setMatrixAt(0, new Matrix4());
    instanced.setMatrixAt(1, new Matrix4().makeTranslation(10, 0, 0));
    instanced.updateMatrixWorld(true);
    expect(ownBox(instanced, out)).toBe(true);
    expect(out.min.x).toBeCloseTo(-1, 9);
    expect(out.max.x).toBeCloseTo(11, 9);

    const skinnedGeometry = geometry.clone();
    const position = skinnedGeometry.attributes["position"];
    if (position === undefined) throw new Error("missing position attribute");
    const count = position.count;
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) weights[i * 4] = 1;
    skinnedGeometry.setAttribute(
      "skinIndex",
      new Uint16BufferAttribute(new Uint16Array(count * 4), 4),
    );
    skinnedGeometry.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
    const bone = new Bone();
    const skinned = new SkinnedMesh(skinnedGeometry, material);
    skinned.add(bone);
    skinned.bind(new Skeleton([bone]));
    bone.position.set(5, 0, 0);
    skinned.updateMatrixWorld(true);
    expect(ownBox(skinned, out)).toBe(true);
    expect(out.min.x).toBeCloseTo(4, 9);
    expect(out.max.x).toBeCloseTo(6, 9);

    const points = new Points(geometry, new PointsMaterial());
    points.updateMatrixWorld(true);
    expect(ownBox(points, out)).toBe(true);
    expect(out.max.toArray()).toEqual([1, 2, 3]);

    const line = new Line(geometry, new LineBasicMaterial());
    line.updateMatrixWorld(true);
    expect(ownBox(line, out)).toBe(true);
    expect(out.max.toArray()).toEqual([1, 2, 3]);

    const sprite = new Sprite(new SpriteMaterial());
    sprite.updateMatrixWorld(true);
    expect(ownBox(sprite, out)).toBe(true);
    expect(out.isEmpty()).toBe(false);

    const empty = new Object3D();
    empty.updateMatrixWorld(true);
    expect(ownBox(empty, out)).toBe(false);
  });

  it("never runtime-imports guarded Three.js classes or Material in src or dist", () => {
    const forbidden = [
      "InstancedMesh",
      "SkinnedMesh",
      "Mesh",
      "Points",
      "Line",
      "Sprite",
      "Material",
    ];
    for (const rel of ["../../src/three/writer.ts", "../../dist/three/writer.js"]) {
      const source = readFileSync(new URL(rel, import.meta.url), "utf8");
      expect(source).not.toMatch(/import\s+(?!\{)[\s\S]*?from\s+["']three["']/);
      const matches = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']three["']/g)];
      expect(matches).toHaveLength(1);
      const runtimeImports = (matches[0]?.[1] ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part !== "" && !part.startsWith("type "));
      for (const name of forbidden) expect(runtimeImports).not.toContain(name);
      expect(runtimeImports.sort()).toEqual(["Box3", "Euler", "Object3D", "Quaternion", "Vector3"]);
    }
  });
});

describe("E126: defer material cloning until effective opacity < 1", () => {
  it("keeps strict material identity while opaque, clones only when < 1, and restores on detach/dispose", () => {
    const writer = createThreeWriter({ render: () => {} });
    const original = new MeshBasicMaterial({ opacity: 1, transparent: false });
    const mesh = new Mesh(new BoxGeometry(), original);

    writer.write(mesh, {});
    expect(mesh.material).toBe(original);
    writer.write(mesh, { opacity: 1 });
    expect(mesh.material).toBe(original);
    writer.write(mesh, { opacity: 2 });
    expect(mesh.material).toBe(original);

    writer.write(mesh, { opacity: 0.5 });
    const cloned = mesh.material;
    expect(cloned).not.toBe(original);
    expect(original.opacity).toBe(1);
    expect(cloned.opacity).toBeCloseTo(0.5, 9);
    expect(cloned.transparent).toBe(true);

    writer.write(mesh, { opacity: 1 });
    expect(mesh.material).toBe(cloned);
    expect(cloned.opacity).toBeCloseTo(1, 9);
    expect(cloned.transparent).toBe(false);

    const disposeClone = vi.spyOn(cloned, "dispose");
    const replacement = new MeshBasicMaterial({ opacity: 0.7, transparent: false });
    mesh.material = replacement;
    writer.write(mesh, { opacity: 1 });
    expect(disposeClone).toHaveBeenCalledTimes(1);
    expect(mesh.material).toBe(replacement);

    writer.write(mesh, { opacity: 0.5 });
    const replacedClone = mesh.material;
    expect(replacedClone).not.toBe(replacement);
    expect(replacement.opacity).toBeCloseTo(0.7, 9);
    expect(replacedClone.opacity).toBeCloseTo(0.35, 9);

    writer.detach(mesh);
    expect(mesh.material).toBe(replacement);

    const group = new Group();
    const keptMat = new MeshBasicMaterial({ opacity: 1 });
    const keptMesh = new Mesh(new BoxGeometry(), keptMat);
    group.add(keptMesh);
    writer.write(keptMesh, { opacity: 0.4 });
    expect(keptMesh.material).not.toBe(keptMat);
    writer.detach(keptMesh, { keep: true });
    writer.dispose?.();
    expect(keptMesh.material).toBe(keptMat);
  });
});

describe("E131: Three.js non-finite rotations", () => {
  it("drops non-finite rotate, rotateX, and rotateY without introducing NaN into quaternion", () => {
    const writer = createThreeWriter({ render: () => {} });
    const obj = new Object3D();
    const restQuat = new Quaternion().setFromEuler(new Euler(0.2, -0.3, 0.4, EULER_ORDER_3D));
    obj.quaternion.copy(restQuat);

    for (const pose of [
      { rotate: Number.NaN },
      { rotateX: Number.POSITIVE_INFINITY },
      { rotateY: Number.NEGATIVE_INFINITY },
      { rotateX: Number.NaN, rotateY: Number.POSITIVE_INFINITY, rotate: Number.NEGATIVE_INFINITY },
    ]) {
      writer.write(obj, pose);
      expect(obj.quaternion.toArray().every(Number.isFinite)).toBe(true);
      expect(obj.quaternion.toArray()).toEqual(restQuat.toArray());
    }
  });
});
