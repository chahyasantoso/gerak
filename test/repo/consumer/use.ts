import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Move,
  type World,
} from "gerak";
import {
  composeWriters,
  createDomWriter,
  createFrameClock,
  isDomNode,
  routeWriters,
} from "gerak/dom";
import { createThreeWriter, lensOf } from "gerak/three";
import { Object3D, PerspectiveCamera } from "three";
import {
  along,
  follow,
  keyframes,
  loop,
  oscillate,
  path,
  scrub,
  springTo,
  type Path,
} from "gerak/moves";

const nudge: Move<{ readonly by: number }> = (t, start, params) =>
  t > 100 ? null : { x: (start.pose.x ?? 0) + params.by };

const peek: Move<{ readonly target: { readonly id: number } }> = (t, start, params, world: World) =>
  world.poseOf(params.target, start.at + t);

const clock = createManualClock();
const engine = createEngine({ clock, writer: createCollectingWriter<object>(clock) });
const leader = engine.element({}, { x: 0 });
leader.run(nudge, { by: 4 });
leader.run(springTo, { to: { x: 10 } });
leader.release("hover", { ms: 200, at: 500 });
engine.element({}, { x: 0 }).run(follow, { target: leader, offset: { x: 5 }, ms: 100 });
engine.element({}, { x: 0 }).run(peek, { target: leader });

const swoop: Path = path("M 0 0 C 40 -80 120 -80 160 0");
const ambient = engine.element({}, { x: 0, y: 0 });
ambient.lane("bob", { mode: "add" });
ambient.run(oscillate, { by: { y: 6 }, ms: 1200 }, { lane: "bob" });
ambient.run(loop(along, { ms: 800 }), { path: swoop, ms: 800, rotate: true });
const progress = engine.value(0);
engine.element({}, { opacity: 0 }).run(
  scrub(keyframes, { ms: 1 }),
  {
    stops: [
      { at: 0.5, to: { opacity: 1 } },
      { at: 1, to: { opacity: 0 } },
    ],
  },
  { time: progress },
);

export const live = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
live.element(document.createElement("div"), { x: 0, z: 2 });
live.element(document.createElementNS("http://www.w3.org/2000/svg", "path"), {
  opacity: 1,
  draw: 0,
});

export const customDom = createDomWriter({
  custom: {
    count: (node, value) => {
      node.textContent = value === undefined ? "" : String(value);
    },
  },
});

export const composedDom = composeWriters(createDomWriter(), {
  write() {},
  detach() {},
  flush() {},
});

export const mixed = createEngine({
  clock: createManualClock(),
  writer: routeWriters(isDomNode, createDomWriter(), createThreeWriter({ render() {} })),
});
mixed.element(new Object3D(), { x: 0, scaleZ: 1 });
export const cameraLens = lensOf(new PerspectiveCamera(45, 16 / 9));
