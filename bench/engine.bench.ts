import { createEngine, createManualClock, type Element, type Pose } from "../src/core/index.ts";
import {
  along,
  easeTo,
  follow,
  keyframes,
  kick,
  loop,
  oscillate,
  path,
  scrub,
  springTo,
} from "../src/moves/index.ts";

type Node = { readonly i: number };

const quietWriter = {
  write: (_node: Node, _pose: Pose): void => {},
  detach: (_node: Node): void => {},
};

function page() {
  const clock = createManualClock(0);
  const engine = createEngine({ clock, writer: quietWriter });
  return { clock, engine };
}

/** The median ms of `rounds` runs of `body`, after one warm-up run. */
function median(rounds: number, body: () => number): number {
  body();
  const times: number[] = [];
  for (let i = 0; i < rounds; i += 1) times.push(body());
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)] ?? Number.NaN;
}

const FRAME = 1000 / 60;

/** ms per frame while `count` elements each run one spring. */
function springs(count: number): number {
  const { clock, engine } = page();
  for (let i = 0; i < count; i += 1)
    engine.element({ i }, { x: 0, y: 0 }).run(springTo, { to: { x: 100 + i, y: 50 } });
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) clock.step(FRAME);
  return (performance.now() - start) / 30;
}

/** ms per frame with three lanes per element: a spring, an add-lane sway and a hover lane. */
function lanes(count: number): number {
  const { clock, engine } = page();
  for (let i = 0; i < count; i += 1) {
    const card = engine.element({ i }, { x: 0, y: 0, scale: 1 });
    card.lane("hover", { mode: "replace", order: 2 });
    card.run(springTo, { to: { x: 100 } });
    card.run(oscillate, { by: { y: 4 }, ms: 1200 }, { lane: "wobble" });
    card.run(springTo, { to: { scale: 1.1 } }, { lane: "hover" });
  }
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) clock.step(FRAME);
  return (performance.now() - start) / 30;
}

/** ms per frame when every element is re-aimed every third frame (pointer-driven motion). */
function reaim(count: number): number {
  const { clock, engine } = page();
  const runs = [];
  for (let i = 0; i < count; i += 1)
    runs.push(engine.element({ i }, { x: 0 }).run(springTo, { to: { x: 100 } }));
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) {
    if (f % 3 === 0) for (const run of runs) run.change({ to: { x: (f * 7) % 200 } });
    clock.step(FRAME);
  }
  return (performance.now() - start) / 30;
}

/** ms per frame scrubbing one value that `count` elements run on, set once per frame. */
function scrubbed(count: number): number {
  const { clock, engine } = page();
  const progress = engine.value(0);
  for (let i = 0; i < count; i += 1)
    engine
      .element({ i }, { x: 0, opacity: 1 })
      .run(scrub(easeTo, { ms: 1 }), { to: { x: 200, opacity: 0 }, ms: 1 }, { time: progress });
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) {
    progress.set((f % 10) / 10);
    clock.step(FRAME);
  }
  return (performance.now() - start) / 30;
}

/** ms per frame for a chain of followers behind one leader. */
function chain(count: number): number {
  const { clock, engine } = page();
  let leader: Element<Node> = engine.element({ i: -1 }, { x: 0, y: 0 });
  leader.run(oscillate, { by: { x: 100, y: 40 }, ms: 900 });
  for (let i = 0; i < count; i += 1) {
    const next = engine.element({ i }, { x: 0, y: 0 });
    next.run(follow, { target: leader, ms: 200 });
    leader = next;
  }
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) clock.step(FRAME);
  return (performance.now() - start) / 30;
}

/** ms per frame while `count` elements loop a move that ends before each round does. */
function looped(count: number): number {
  const { clock, engine } = page();
  for (let i = 0; i < count; i += 1)
    engine.element({ i }, { x: 0 }).run(loop(easeTo, { ms: 600 }), { to: { x: 50 }, ms: 200 });
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) clock.step(FRAME);
  return (performance.now() - start) / 30;
}

const wave = path("M 0 0 C 50 -80 100 80 150 0 S 250 -80 300 0");

/** ms per frame while `count` elements each run smooth keyframes and travel a path. */
function shaped(count: number): number {
  const { clock, engine } = page();
  const stops = [100, 200, 300, 400, 500].map((at, k) => ({
    at,
    to: { opacity: k % 2, scale: 1 + k / 10 },
  }));
  for (let i = 0; i < count; i += 1) {
    const element = engine.element({ i }, { x: 0, y: 0, opacity: 1, scale: 1 });
    element.run(keyframes, { stops, smooth: true }, { lane: "look" });
    element.run(along, { path: wave, ms: 600, rotate: true });
  }
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) clock.step(FRAME);
  return (performance.now() - start) / 30;
}

/** ms for one draw when `count` elements have all settled and nothing moves. */
function idle(count: number): number {
  const { clock, engine } = page();
  for (let i = 0; i < count; i += 1)
    engine.element({ i }, { x: 0 }).run(easeTo, { to: { x: 10 }, ms: 16 });
  clock.step(FRAME);
  clock.step(FRAME);
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) engine.draw();
  return (performance.now() - start) / 30;
}

/** ms per frame while one element moves beside `count` derived ones whose input is at rest. */
function derivedAtRest(count: number): number {
  const { clock, engine } = page();
  const still = engine.element({ i: -1 }, { x: 0 });
  engine.element({ i: -2 }, { x: 0 }).run(oscillate, { by: { x: 100 }, ms: 900 });
  for (let i = 0; i < count; i += 1)
    engine.derive({ i }, [still], (pose) => ({ x: (pose.x ?? 0) + i }));
  clock.step(FRAME);
  const start = performance.now();
  for (let f = 0; f < 30; f += 1) clock.step(FRAME);
  return (performance.now() - start) / 30;
}

/** ms to make `count` elements with a kick each and to remove them. */
function churn(count: number): number {
  const { clock, engine } = page();
  const start = performance.now();
  const made = [];
  for (let i = 0; i < count; i += 1) {
    const element = engine.element({ i }, { x: 0 });
    element.run(kick, { speed: { x: 300 } });
    made.push(element);
  }
  clock.step(FRAME);
  for (const element of made) element.remove();
  clock.step(FRAME);
  return performance.now() - start;
}

const cases: readonly [string, () => number][] = [
  ["springs, 500 elements (ms/frame)", () => springs(500)],
  ["three lanes, 200 elements (ms/frame)", () => lanes(200)],
  ["re-aim every 3rd frame, 300 elements (ms/frame)", () => reaim(300)],
  ["scrub one value, 300 elements (ms/frame)", () => scrubbed(300)],
  ["follow chain of 60 (ms/frame)", () => chain(60)],
  ["loop past its move's end, 200 elements (ms/frame)", () => looped(200)],
  ["smooth keyframes and a path, 200 elements (ms/frame)", () => shaped(200)],
  ["idle draw, 1000 settled (ms/draw)", () => idle(1000)],
  ["derived from one at rest, 300 elements (ms/frame)", () => derivedAtRest(300)],
  ["make, kick and remove 500 (ms)", () => churn(500)],
];

const rounds = Number(process.argv[2] ?? 7);
for (const [name, body] of cases)
  console.log(`${median(rounds, body).toFixed(3).padStart(9)}  ${name}`);
