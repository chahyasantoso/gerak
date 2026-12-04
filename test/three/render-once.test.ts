import { Group, Mesh, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { createEngine, createManualClock } from "../../src/core/index.ts";
import { composeWriters, routeWriters } from "../../src/dom/index.ts";
import { createThreeWriter, renderOnce } from "../../src/three/index.ts";
import { hold } from "../core/fixtures.ts";

function setup() {
  const clock = createManualClock(0);
  let renders = 0;
  const frame = renderOnce(() => (renders += 1));
  const a = createThreeWriter({ render: frame.mark });
  const b = createThreeWriter({ render: frame.mark });
  const isMesh = (node: Mesh | Group): node is Mesh => node instanceof Mesh;
  const engine = createEngine<Mesh | Group>({
    clock,
    writer: composeWriters(routeWriters<Mesh, Group>(isMesh, a, b), frame),
  });
  const one = engine.element(new Mesh(), { x: 0 });
  const two = engine.element(new Group(), { x: 0 });
  return { clock, engine, frame, one, two, renders: () => renders };
}

describe("E68: renderOnce", () => {
  it("renders once for a tick where both writers wrote", () => {
    const s = setup();
    s.one.run(hold, { pose: { x: 1 } });
    s.two.run(hold, { pose: { x: 2 } });
    s.clock.step(16);
    expect(s.renders()).toBe(1);
  });

  it("renders once for a tick where one writer wrote, and never on idle ticks", () => {
    const s = setup();
    s.one.run(hold, { pose: { x: 1 } });
    s.two.run(hold, { pose: { x: 2 } });
    s.clock.step(16);
    for (let i = 0; i < 5; i += 1) s.clock.step(16);
    expect(s.renders()).toBe(1);
    s.two.run(hold, { pose: { x: 3 } });
    s.clock.step(16);
    expect(s.renders()).toBe(2);
    s.clock.step(16);
    expect(s.renders()).toBe(2);
  });

  it("renders once for a tick where only a watch fired and marked", () => {
    const s = setup();
    const v = s.engine.value(0);
    s.clock.step(16);
    const before = s.renders();
    s.engine.watch(v, () => s.frame.mark());
    s.clock.step(16);
    expect(s.renders()).toBe(before + 1);
    s.clock.step(16);
    expect(s.renders()).toBe(before + 1);
    v.set(1);
    s.clock.step(16);
    expect(s.renders()).toBe(before + 2);
  });

  it("never renders in a tick where a watch fired without marking", () => {
    const s = setup();
    const v = s.engine.value(0);
    s.clock.step(16);
    const before = s.renders();
    s.engine.watch(v, () => {});
    s.clock.step(16);
    v.set(1);
    s.clock.step(16);
    expect(s.renders()).toBe(before);
  });

  it("accepts Object3D nodes without a route", () => {
    const clock = createManualClock(0);
    let renders = 0;
    const frame = renderOnce(() => (renders += 1));
    const writer = createThreeWriter({ render: frame.mark });
    const engine = createEngine<Object3D>({ clock, writer: composeWriters(writer, frame) });
    engine.element(new Group(), { x: 1 });
    clock.step(16);
    expect(renders).toBe(1);
  });
});
