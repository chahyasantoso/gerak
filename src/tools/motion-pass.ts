import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Element,
  type MotionScene,
  type Pose,
  type RunInfo,
  type Start,
} from "../core/index.ts";
import { derivedInputs } from "../core/derived.ts";
import { gridOf } from "../moves/stepped.ts";
import { isRecord, type MotionStep } from "./motion-script.ts";

const FRAME_60 = 1000 / 60;
/** Two values as near as this are the same. */
export const NEAR_TOLERANCE = 1e-6;
/** A call this near a frame's time, in ms, is at it. */
export const TIME_TOLERANCE = 1e-6;

const BROWSER_GLOBALS = new Set<string>([
  "document",
  "window",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "HTMLElement",
  "SVGElement",
  "Element",
  "Node",
  "getComputedStyle",
  "navigator",
  "location",
  "localStorage",
  "sessionStorage",
  "matchMedia",
  "ResizeObserver",
  "IntersectionObserver",
  "MutationObserver",
  "DOMRect",
  "CSS",
  "innerWidth",
  "innerHeight",
  "devicePixelRatio",
]);

interface MotionToken {
  readonly name: string;
  readonly props?: Readonly<Record<string, unknown>>;
}

export interface FrameSnapshot {
  readonly index: number;
  readonly time: number;
  readonly poses: ReadonlyMap<string, Pose>;
}

/** An input call made by a pass, at its clock time. */
interface Action {
  readonly time: number;
  readonly input: string;
  readonly args: readonly unknown[];
}

/** A sweep that began elsewhere than the script had left its input, which moves there in one frame. */
export interface Leap {
  readonly time: number;
  readonly input: string;
  readonly left: number;
  readonly from: number;
}

/** How a pass decides its calls: from the script, waiting for rest when slow, or the calls another pass made. */
export type PassPlan =
  | {
      readonly kind: "script";
      readonly bursts: readonly (readonly MotionStep[])[];
      readonly slow: boolean;
      readonly settle: number;
    }
  | {
      readonly kind: "calls";
      readonly actions: readonly Action[];
      readonly burstEndTimes: readonly number[];
    };

export interface BurstEnd {
  readonly poses: ReadonlyMap<string, Pose>;
  /** Elements written in the burst's last frame: still moving, so not compared. */
  readonly moving: ReadonlySet<string>;
}

export interface PassResult {
  readonly frames: readonly FrameSnapshot[];
  readonly burstEnds: readonly BurstEnd[];
  readonly burstEndTimes: readonly number[];
  readonly actions: readonly Action[];
  readonly seenBaseNames: ReadonlySet<string>;
  readonly errors: readonly string[];
  readonly stillMoving: readonly string[];
  readonly probes: Readonly<Record<string, Readonly<Record<string, Pose>>>>;
  readonly runs: Readonly<Record<string, Readonly<Record<string, readonly RunInfo[]>>>>;
  readonly steppedKeys: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<number>>>;
  readonly derivedFrom: ReadonlyMap<string, readonly string[]>;
  /** The times of the frames each element was cut in. */
  readonly cuts: ReadonlyMap<string, readonly number[]>;
  readonly leaps: readonly Leap[];
  /** Elements with a run that asked to play with reduced motion. */
  readonly playing: ReadonlySet<string>;
}

let importCounter = 0;

function formatError(error: unknown, modulePath: string, context: string): string {
  if (error instanceof ReferenceError) {
    const match = /^([A-Za-z_$][\w$]*) is not defined\b/.exec(error.message);
    const name = match?.[1];
    if (name !== undefined && BROWSER_GLOBALS.has(name))
      return `${basename(modulePath)} reads \`${name}\`, a browser global: keep the page out of the motion module`;
  }
  const message = error instanceof Error ? error.message : String(error);
  return `${context}: ${message}`;
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(NEAR_TOLERANCE, NEAR_TOLERANCE * Math.abs(b));
}

function frameTime(index: number, fps: number): number {
  return (index * 1000) / fps;
}

export async function runPass(
  modulePath: string,
  plan: PassPlan,
  options: { readonly fps: number; readonly recordProbes: boolean; readonly reduced?: boolean },
): Promise<PassResult> {
  const errors: string[] = [];
  const frames: FrameSnapshot[] = [];
  const burstEnds: BurstEnd[] = [];
  const burstEndTimes: number[] = [];
  const actions: Action[] = [];
  const seenBaseNames = new Set<string>();
  const probes: Record<string, Readonly<Record<string, Pose>>> = {};
  const runs: Record<string, Readonly<Record<string, readonly RunInfo[]>>> = {};
  const steppedKeys = new Map<string, Map<string, Set<number>>>();
  const derivedFrom = new Map<string, readonly string[]>();
  const leaps: Leap[] = [];
  const playing = new Set<string>();
  /** The number each input was last given. */
  const given = new Map<string, number>();
  const failed = (): PassResult => ({
    frames,
    burstEnds,
    burstEndTimes,
    actions,
    seenBaseNames,
    errors,
    stillMoving: [],
    probes,
    runs,
    steppedKeys,
    derivedFrom,
    cuts: new Map(),
    leaps,
    playing,
  });

  importCounter += 1;
  const url = `${pathToFileURL(resolve(modulePath)).href}?pass=${importCounter}`;
  let loaded: unknown;
  try {
    loaded = await import(url);
  } catch (error) {
    errors.push(formatError(error, modulePath, `loading ${basename(modulePath)}`));
    return failed();
  }
  if (!isRecord(loaded) || typeof loaded["default"] !== "function") {
    errors.push(`${basename(modulePath)} must have a default export function`);
    return failed();
  }

  const clock = createManualClock(0);
  const writer = createCollectingWriter<MotionToken>(clock);
  const engine = createEngine({ clock, writer });
  if (options.reduced === true) engine.reduceMotion(true);
  const elementNamesById = new Map<number, string>();
  const stubWorld = { poseOf: () => ({}) };
  engine.onCall((call) => {
    if (call.kind === "element") {
      elementNamesById.set(call.element, call.node.name);
      return;
    }
    if (call.kind !== "run") return;
    const name = elementNamesById.get(call.element);
    if (name === undefined) return;
    if (call.reduced === "play") playing.add(name);
    call.bound((move, params) => {
      const inputIds = derivedInputs(move, params);
      if (inputIds !== undefined) {
        const inputNames: string[] = [];
        for (const id of inputIds) {
          const inputName = elementNamesById.get(id);
          if (inputName !== undefined) inputNames.push(inputName);
        }
        derivedFrom.set(name, inputNames);
      }
      const moveFps = gridOf(move);
      if (moveFps === undefined) return;
      try {
        const start: Start = { at: call.at ?? call.time, pose: {}, speed: {}, mode: "replace" };
        const pose = move(0, start, params, stubWorld);
        if (pose === null) return;
        let byKey = steppedKeys.get(name);
        if (byKey === undefined) {
          byKey = new Map<string, Set<number>>();
          steppedKeys.set(name, byKey);
        }
        for (const key of Object.keys(pose)) {
          let grids = byKey.get(key);
          if (grids === undefined) {
            grids = new Set<number>();
            byKey.set(key, grids);
          }
          grids.add(moveFps);
        }
      } catch {
        // A move that throws at t = 0 gets no stepped allowance.
      }
    });
  });
  const counts = new Map<string, number>();
  const handles = new Map<string, Element<MotionToken>>();
  const kept = <E extends Element<MotionToken>>(node: MotionToken, made: E): E => {
    handles.set(node.name, made);
    return made;
  };
  const handed: MotionScene<MotionToken> = {
    engine: {
      ...engine,
      element: (node, rest) => kept(node, engine.element(node, rest)),
      derive: (node, inputs, fn) => kept(node, engine.derive(node, inputs, fn)),
      deriveAll: (nodes, inputs, fn) => {
        const made = engine.deriveAll(nodes, inputs, fn);
        nodes.forEach((node, i) => {
          const one = made[i];
          if (one !== undefined) kept(node, one);
        });
        return made;
      },
    },
    node: (name, props) => {
      seenBaseNames.add(name);
      const count = (counts.get(name) ?? 0) + 1;
      counts.set(name, count);
      const tokenName = count === 1 ? name : `${name}#${count}`;
      return props === undefined ? { name: tokenName } : { name: tokenName, props };
    },
  };
  // A page hands the module only these two, so reading any other key fails here as it would there.
  const scene = new Proxy(handed, {
    get(target, key) {
      if (key === "engine") return target.engine;
      if (key === "node") return target.node;
      if (typeof key === "symbol") return undefined;
      throw new TypeError(
        `gerak: a motion module's scene has only engine and node, not "${key}"; read the time with engine.time().current`,
      );
    },
  });

  let inputs: Record<string, unknown>;
  try {
    const made: unknown = Reflect.apply(loaded["default"], undefined, [scene]);
    if (!isRecord(made)) {
      errors.push(
        `${basename(modulePath)} default export must return an object of input functions`,
      );
      return failed();
    }
    inputs = made;
  } catch (error) {
    errors.push(formatError(error, modulePath, `${basename(modulePath)} default export`));
    return failed();
  }

  const live = new Map<MotionToken, Pose>();
  let writeCursor = 0;
  let detachCursor = 0;
  let lastFrameWritten = new Set<string>();

  const syncLive = (): Set<string> => {
    const writtenNow = new Set<string>();
    while (writeCursor < writer.writes.length) {
      const entry = writer.writes[writeCursor];
      writeCursor += 1;
      if (entry === undefined) continue;
      live.set(entry.node, entry.pose);
      writtenNow.add(entry.node.name);
    }
    while (detachCursor < writer.detached.length) {
      const entry = writer.detached[detachCursor];
      detachCursor += 1;
      if (entry === undefined) continue;
      live.delete(entry.node);
    }
    return writtenNow;
  };

  /** Each element's pose. One that has not moved since an earlier call has the same object as then. */
  const posesNow = (): Map<string, Pose> => {
    syncLive();
    return new Map([...live].map(([token, pose]) => [token.name, pose]));
  };

  let nextFrame = 0;
  const drawNextFrame = (): void => {
    const t = frameTime(nextFrame, options.fps);
    clock.to(t);
    lastFrameWritten = syncLive();
    frames.push({ index: nextFrame, time: t, poses: posesNow() });
    nextFrame += 1;
  };

  /** Draws every frame up to `time`, then moves the clock there: a call within rounding of a frame time
   * comes after that frame, at every frame rate. */
  const advanceTo = (time: number): void => {
    while (frameTime(nextFrame, options.fps) <= time + TIME_TOLERANCE) drawNextFrame();
    if (time > clock.now()) clock.set(time);
  };

  /** The elements the last frame wrote, when the engine still has motion to draw. */
  const stillMovingNow = (): string[] => (clock.pending() ? [...lastFrameWritten] : []);

  const waitUntilRest = (maxMs: number): void => {
    const deadline = clock.now() + maxMs;
    while (clock.pending() && frameTime(nextFrame, options.fps) <= deadline) drawNextFrame();
  };

  const invokeInput = (name: string, args: readonly unknown[]): void => {
    actions.push({ time: clock.now(), input: name, args });
    if (typeof args[0] === "number") given.set(name, args[0]);
    const fn = inputs[name];
    if (typeof fn !== "function") {
      errors.push(`input "${name}" is not returned by ${basename(modulePath)}`);
      return;
    }
    try {
      Reflect.apply(fn, undefined, args);
    } catch (error) {
      errors.push(formatError(error, modulePath, `input "${name}"`));
    }
  };

  const endBurst = (): void => {
    burstEnds.push({ poses: posesNow(), moving: new Set(stillMovingNow()) });
    burstEndTimes.push(clock.now());
  };

  switch (plan.kind) {
    case "script": {
      let currentTime = 0;
      for (const burst of plan.bursts) {
        burst.forEach((step, stepIndex) => {
          if (plan.slow && stepIndex > 0 && !step.joined) {
            waitUntilRest(plan.settle);
            currentTime = clock.now();
          } else currentTime += step.after;
          switch (step.kind) {
            case "call":
              advanceTo(currentTime);
              invokeInput(step.call, step.args);
              break;
            case "sweep": {
              const count = Math.max(1, Math.round(step.ms / FRAME_60));
              const left = given.get(step.sweep);
              if (left !== undefined && !step.joined && !near(left, step.from))
                leaps.push({
                  time: currentTime + step.ms / count,
                  input: step.sweep,
                  left,
                  from: step.from,
                });
              for (let i = 1; i <= count; i += 1) {
                advanceTo(currentTime + (step.ms * i) / count);
                invokeInput(step.sweep, [
                  step.from + ((step.to - step.from) * i) / count,
                  ...step.args,
                ]);
              }
              currentTime += step.ms;
              break;
            }
            case "probe":
              advanceTo(currentTime);
              if (options.recordProbes) {
                const poses = posesNow();
                probes[step.probe] = Object.fromEntries(poses);
                runs[step.probe] = Object.fromEntries(
                  [...poses.keys()].map((name) => [name, handles.get(name)?.runs() ?? []]),
                );
              }
              break;
          }
        });
        waitUntilRest(plan.settle);
        currentTime = clock.now();
        endBurst();
      }
      break;
    }
    case "calls": {
      let next = 0;
      for (const endTime of plan.burstEndTimes) {
        for (; next < plan.actions.length; next += 1) {
          const action = plan.actions[next];
          if (action === undefined || action.time > endTime) break;
          advanceTo(action.time);
          invokeInput(action.input, action.args);
        }
        advanceTo(endTime);
        endBurst();
      }
      break;
    }
  }

  const cutsByName = new Map<string, number[]>();
  for (const cut of writer.cuts) {
    let times = cutsByName.get(cut.node.name);
    if (times === undefined) {
      times = [];
      cutsByName.set(cut.node.name, times);
    }
    times.push(cut.time);
  }

  const stillMoving = stillMovingNow();
  return {
    frames,
    burstEnds,
    burstEndTimes,
    actions,
    seenBaseNames,
    errors,
    stillMoving,
    probes,
    runs,
    steppedKeys,
    derivedFrom,
    cuts: cutsByName,
    leaps,
    playing,
  };
}
