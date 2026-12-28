import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D, ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { createEngine, createManualClock } from "../../src/core/index.ts";
import { createThreeWriter, type ThreeWriter } from "../../src/three/index.ts";

describe("E63: custom keys on createThreeWriter", () => {
  it("writes a uniform only through its function, with the pose's value", () => {
    const material = new ShaderMaterial({ uniforms: { uHorizon: { value: 0 } } });
    const mesh = new Mesh(new BoxGeometry(), material);
    const writer = createThreeWriter({
      render: () => {},
      custom: {
        uHorizon: (object, value) => {
          if (object instanceof Mesh && object.material instanceof ShaderMaterial)
            object.material.uniforms["uHorizon"]!.value = value;
        },
      },
    });
    writer.write(mesh, { uHorizon: 0.7, x: 1 });
    expect(material.uniforms["uHorizon"]!.value).toBe(0.7);
    expect(mesh.position.x).toBe(1);
  });

  it("leaves transforms alone for a custom key named x", () => {
    const obj = new Object3D();
    obj.position.set(1, 2, 3);
    const seen: number[] = [];
    const writer = createThreeWriter({ render: () => {}, custom: { x: (_o, v) => seen.push(v) } });
    writer.write(obj, { x: 5, y: 1 });
    expect(seen).toEqual([5]);
    expect(obj.position.toArray()).toEqual([1, 3, 3]);
    expect(obj.quaternion.toArray()).toEqual([0, 0, 0, 1]);
    expect(obj.scale.toArray()).toEqual([1, 1, 1]);
  });

  it("leaves materials and visible alone for a custom opacity", () => {
    const material = new MeshBasicMaterial({ opacity: 0.8 });
    const mesh = new Mesh(new BoxGeometry(), material);
    const seen: number[] = [];
    const writer = createThreeWriter({
      render: () => {},
      custom: { opacity: (_o, v) => seen.push(v) },
    });
    writer.write(mesh, { opacity: 0 });
    expect(seen).toEqual([0]);
    expect(mesh.visible).toBe(true);
    expect(mesh.material).toBe(material);
    expect(material.opacity).toBe(0.8);
    expect(material.transparent).toBe(false);
  });

  it("calls the function only when the value changes", () => {
    const obj = new Object3D();
    const seen: number[] = [];
    const writer = createThreeWriter({ render: () => {}, custom: { u: (_o, v) => seen.push(v) } });
    writer.write(obj, { u: 1 });
    writer.write(obj, { u: 1, x: 2 });
    writer.write(obj, { u: 2 });
    expect(seen).toEqual([1, 2]);
  });

  it("calls the function with the first-written value once when a pose drops the key", () => {
    const obj = new Object3D();
    const seen: number[] = [];
    const writer = createThreeWriter({ render: () => {}, custom: { u: (_o, v) => seen.push(v) } });
    writer.write(obj, { u: 3 });
    writer.write(obj, { u: 5 });
    writer.write(obj, {});
    writer.write(obj, {});
    expect(seen).toEqual([3, 5, 3]);
    writer.write(obj, { u: 3 });
    expect(seen).toEqual([3, 5, 3]);
  });

  it("restores the first-written value when a run stops carrying the key", () => {
    const clock = createManualClock(0);
    const obj = new Object3D();
    const seen: number[] = [];
    const engine = createEngine({
      clock,
      writer: createThreeWriter({ render: () => {}, custom: { u: (_o, v) => seen.push(v) } }),
    });
    const el = engine.element(obj, {});
    el.run((t) => (t < 100 ? { u: 10 + t } : {}), {});
    clock.to(0);
    clock.to(50);
    clock.to(150);
    expect(seen[0]).toBe(10);
    expect(seen.at(-1)).toBe(10);
    expect(seen).toContain(60);
  });

  it("skips non-finite values", () => {
    const obj = new Object3D();
    const seen: number[] = [];
    const writer = createThreeWriter({ render: () => {}, custom: { u: (_o, v) => seen.push(v) } });
    writer.write(obj, { u: Number.NaN });
    writer.write(obj, { u: Number.POSITIVE_INFINITY });
    expect(seen).toEqual([]);
    writer.write(obj, { u: 2 });
    expect(seen).toEqual([2]);
  });

  it("marks the writer dirty so flush renders", () => {
    let renders = 0;
    const writer = createThreeWriter({ render: () => (renders += 1), custom: { u: () => {} } });
    writer.write(new Object3D(), { u: 1 });
    writer.flush?.();
    expect(renders).toBe(1);
  });

  it("gives the same values at 60 and 30 fps at shared times", () => {
    const sample = (step: number, frames: number): Map<string, number> => {
      const clock = createManualClock(0);
      const obj = new Object3D();
      const out = new Map<string, number>();
      const writer = createThreeWriter({
        render: () => {},
        custom: { u: (_o, v) => out.set(clock.now().toFixed(3), v) },
      });
      const engine = createEngine({ clock, writer });
      engine.element(obj, {}).run((t) => ({ u: Math.sin(t / 97) + t / 1000 }), {});
      for (let i = 1; i <= frames; i += 1) clock.to(i * step);
      return out;
    };
    const fast = sample(1000 / 60, 120);
    const slow = sample(1000 / 30, 60);
    expect(slow.size).toBeGreaterThan(30);
    for (const [time, value] of slow) {
      const other = fast.get(time);
      expect(other).toBeDefined();
      expect(other).toBeCloseTo(value, 9);
    }
  });
});

describe("E63: custom key edge cases", () => {
  const track = () => {
    const seen: number[] = [];
    const writer = createThreeWriter({ render: () => {}, custom: { u: (_o, v) => seen.push(v) } });
    return { seen, writer, obj: new Object3D() };
  };

  it("calls the function with a different value when a dropped key is carried again", () => {
    const { seen, writer, obj } = track();
    writer.write(obj, { u: 3 });
    writer.write(obj, {});
    writer.write(obj, { u: 8 });
    expect(seen).toEqual([3, 3, 8]);
  });

  it("restores the first value when a key is carried, then non-finite, then dropped", () => {
    const { seen, writer, obj } = track();
    writer.write(obj, { u: 3 });
    writer.write(obj, { u: 6 });
    writer.write(obj, { u: Number.NaN });
    writer.write(obj, {});
    expect(seen).toEqual([3, 6, 3]);
  });

  it("does not mark a key written when its function throws", () => {
    let calls = 0;
    const writer = createThreeWriter({
      render: () => {},
      custom: {
        u: () => {
          calls += 1;
          if (calls === 1) throw new Error("boom");
        },
      },
    });
    const obj = new Object3D();
    expect(() => writer.write(obj, { u: 1 })).toThrow("boom");
    writer.write(obj, { u: 1 });
    expect(calls).toBe(2);
  });
});

describe("E125: addCustom on createThreeWriter", () => {
  it("adds custom keys after creation, overrides built-ins, restores first value on drop, and renders on flush", () => {
    let renders = 0;
    const material = new MeshBasicMaterial({ opacity: 0.9 });
    const mesh = new Mesh(new BoxGeometry(), material);
    mesh.position.set(1, 2, 3);
    const writer: ThreeWriter = createThreeWriter({ render: () => (renders += 1) });
    writer.write(mesh, { x: 4, opacity: 0.5 });
    expect(mesh.position.x).toBe(5);
    expect(mesh.material).not.toBe(material);

    const seen: Array<[string, number]> = [];
    writer.addCustom({
      u: (_o, value) => seen.push(["u", value]),
      x: (_o, value) => seen.push(["x", value]),
      opacity: (_o, value) => seen.push(["opacity", value]),
    });
    writer.write(mesh, { u: 3, x: 9, opacity: 0 });
    writer.flush?.();
    expect(renders).toBe(1);
    expect(seen).toEqual([
      ["u", 3],
      ["x", 9],
      ["opacity", 0],
    ]);
    expect(mesh.position.x).toBe(1);
    expect(mesh.visible).toBe(true);

    writer.write(mesh, { u: 6 });
    writer.write(mesh, {});
    writer.write(mesh, {});
    expect(seen).toEqual([
      ["u", 3],
      ["x", 9],
      ["opacity", 0],
      ["u", 6],
      ["x", 9],
      ["opacity", 0],
      ["u", 3],
    ]);
  });

  it("replaces an existing custom key and calls the new writer even when the value is unchanged", () => {
    const obj = new Object3D();
    const first: number[] = [];
    const second: number[] = [];
    const writer = createThreeWriter({
      render: () => {},
      custom: { u: (_o, value) => first.push(value) },
    });
    writer.write(obj, { u: 2 });
    writer.write(obj, { u: 5 });
    writer.addCustom({ u: (_o, value) => second.push(value) });
    writer.write(obj, { u: 5 });
    writer.write(obj, {});
    expect(first).toEqual([2, 5]);
    expect(second).toEqual([5, 2]);
  });

  it("throws after dispose", () => {
    const writer = createThreeWriter({ render: () => {} });
    writer.dispose?.();
    expect(() => writer.addCustom({ u: () => {} })).toThrow("gerak: addCustom after dispose");
  });
});
