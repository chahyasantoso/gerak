import { HIDDEN_OPACITY } from "../core/reader.ts";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  identity,
  type Element,
  type MotionScene,
  type Pose,
  type RunInfo,
  type Start,
} from "../core/index.ts";
import { derivedInputs } from "../core/engine.ts";
import { nearestTurn } from "../moves/math/numbers.ts";
import { gridIndex, gridOf } from "../moves/stepped.ts";
import { jumpsIn, type JumpStep } from "./jumps.ts";
import { turnBetween } from "./turn.ts";

const FRAME_60 = 1000 / 60;
const DEFAULT_SETTLE = 3000;

const NEAR_TOLERANCE = 1e-6;
const TIME_TOLERANCE = 1e-6;

const POSITION_KEYS = ["x", "y", "z", "depth"] as const;
const TURN_KEYS = ["rotate", "rotateX", "rotateY"] as const;
const SCALE_KEYS = ["scale", "scaleX", "scaleY", "scaleZ"] as const;

const POSITION_KEY_SET = new Set<string>(POSITION_KEYS);
const TURN_KEY_SET = new Set<string>(TURN_KEYS);
const SCALE_KEY_SET = new Set<string>(SCALE_KEYS);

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

/** One script step, `after` ms after the step before: an input called once, an input swept every 1/60 s
 * from `from` to `to` over `ms`, or a probe of every pose. */
export type MotionStep =
  | {
      readonly kind: "call";
      readonly call: string;
      readonly args: readonly unknown[];
      readonly after: number;
    }
  | {
      readonly kind: "sweep";
      readonly sweep: string;
      readonly from: number;
      readonly to: number;
      readonly ms: number;
      readonly args: readonly unknown[];
      readonly after: number;
    }
  | { readonly kind: "probe"; readonly probe: string; readonly after: number };

export interface ElementLimits {
  readonly position?: number;
  readonly turn?: number;
  readonly scale?: number;
  readonly steps?: readonly string[];
  readonly [otherKey: string]: number | readonly string[] | undefined;
}

export interface MotionScript {
  readonly bursts: readonly (readonly MotionStep[])[];
  readonly settle: number;
  readonly limits?: Readonly<Record<string, ElementLimits>>;
  /** Whether to play it once more with reduced motion and report what still moves by itself. */
  readonly reduced?: boolean;
}

export interface MotionReport {
  readonly clean: boolean;
  readonly jumps: readonly string[];
  readonly settledOff: readonly string[];
  readonly frameRate: readonly string[];
  readonly errors: readonly string[];
  readonly stillMoving: readonly string[];
  /** What moves by itself with reduced motion on; empty when the script does not ask for that pass. */
  readonly reduced: readonly string[];
  /** What the script itself did that would read as a fault of the motion. */
  readonly notes: readonly string[];
  readonly probes: Readonly<Record<string, Readonly<Record<string, Pose>>>>;
  /** At each probe, each element's held runs, keyed like `probes`. */
  readonly runs: Readonly<Record<string, Readonly<Record<string, readonly RunInfo[]>>>>;
}

interface MotionToken {
  readonly name: string;
  readonly props?: Readonly<Record<string, unknown>>;
}

interface FrameSnapshot {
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
interface Leap {
  readonly time: number;
  readonly input: string;
  readonly left: number;
  readonly from: number;
}

/** How a pass decides its calls: from the script, waiting for rest when slow, or the calls another pass made. */
type PassPlan =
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

interface BurstEnd {
  readonly poses: ReadonlyMap<string, Pose>;
  /** Elements written in the burst's last frame: still moving, so not compared. */
  readonly moving: ReadonlySet<string>;
}

interface PassResult {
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
  readonly cuts: ReadonlyMap<string, readonly number[]>;
  readonly leaps: readonly Leap[];
  /** Elements with a run that asked to play with reduced motion. */
  readonly playing: ReadonlySet<string>;
}

let importCounter = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseStep(raw: unknown, burstIndex: number, stepIndex: number): MotionStep {
  const where = `bursts[${burstIndex}][${stepIndex}]`;
  if (!isRecord(raw)) throw new TypeError(`${where} must be an object`);
  const hasCall = "call" in raw;
  const hasSweep = "sweep" in raw;
  const hasProbe = "probe" in raw;
  const kinds = Number(hasCall) + Number(hasSweep) + Number(hasProbe);
  if (kinds !== 1)
    throw new TypeError(`${where} must have exactly one of "call", "sweep", or "probe"`);
  const after = raw["after"] === undefined ? 0 : raw["after"];
  if (!isNonNegativeFinite(after))
    throw new TypeError(`${where}.after must be a non-negative finite number`);

  if (hasCall) {
    const call = raw["call"];
    if (typeof call !== "string" || call.length === 0)
      throw new TypeError(`${where}.call must be a non-empty string`);
    const args = raw["args"] ?? [];
    if (!Array.isArray(args)) throw new TypeError(`${where}.args must be an array`);
    return { kind: "call", call, args, after };
  }
  if (hasSweep) {
    const sweep = raw["sweep"];
    if (typeof sweep !== "string" || sweep.length === 0)
      throw new TypeError(`${where}.sweep must be a non-empty string`);
    const from = raw["from"];
    const to = raw["to"];
    const ms = raw["ms"];
    if (!isFiniteNumber(from)) throw new TypeError(`${where}.from must be a finite number`);
    if (!isFiniteNumber(to)) throw new TypeError(`${where}.to must be a finite number`);
    if (!isNonNegativeFinite(ms))
      throw new TypeError(`${where}.ms must be a non-negative finite number`);
    const args = raw["args"] ?? [];
    if (!Array.isArray(args)) throw new TypeError(`${where}.args must be an array`);
    return { kind: "sweep", sweep, from, to, ms, args, after };
  }
  const probe = raw["probe"];
  if (typeof probe !== "string" || probe.length === 0)
    throw new TypeError(`${where}.probe must be a non-empty string`);
  return { kind: "probe", probe, after };
}

function parseLimits(raw: unknown): Record<string, ElementLimits> {
  if (!isRecord(raw)) throw new TypeError("limits must be an object");
  const out: Record<string, ElementLimits> = {};
  for (const [name, entry] of Object.entries(raw)) {
    if (!isRecord(entry)) throw new TypeError(`limits.${name} must be an object`);
    const parsed: Record<string, number | readonly string[] | undefined> = {};
    for (const [key, value] of Object.entries(entry)) {
      if (key === "steps") {
        if (!Array.isArray(value) || value.some((item) => typeof item !== "string"))
          throw new TypeError(`limits.${name}.steps must be an array of strings`);
        parsed[key] = value.map((item) => String(item));
      } else {
        if (!isNonNegativeFinite(value))
          throw new TypeError(`limits.${name}.${key} must be a non-negative finite number`);
        parsed[key] = value;
      }
    }
    out[name] = parsed;
  }
  return out;
}

/** Parses and validates a JSON motion script, throwing `TypeError` on invalid input. */
export function parseMotionScript(text: string): MotionScript {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new TypeError(`Invalid motion script JSON: ${message}`);
  }
  if (!isRecord(raw)) throw new TypeError("Motion script must be a JSON object");
  if (!Array.isArray(raw["bursts"])) throw new TypeError("Motion script must have a bursts array");
  const bursts: MotionStep[][] = raw["bursts"].map((burst: unknown, burstIndex: number) => {
    if (!Array.isArray(burst)) throw new TypeError(`bursts[${burstIndex}] must be an array`);
    return burst.map((step: unknown, stepIndex: number) => parseStep(step, burstIndex, stepIndex));
  });
  const settle = raw["settle"] === undefined ? DEFAULT_SETTLE : raw["settle"];
  if (!isNonNegativeFinite(settle))
    throw new TypeError("settle must be a non-negative finite number");
  const reduced = raw["reduced"] ?? false;
  if (typeof reduced !== "boolean") throw new TypeError("reduced must be true or false");
  const limits = raw["limits"] === undefined ? undefined : parseLimits(raw["limits"]);
  return {
    bursts,
    settle,
    ...(limits === undefined ? {} : { limits }),
    ...(reduced ? { reduced } : {}),
  };
}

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

function baseNameOf(name: string): string {
  return name.replace(/#\d+$/, "");
}

export function formatNumber(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(NEAR_TOLERANCE, NEAR_TOLERANCE * Math.abs(b));
}

function frameTime(index: number, fps: number): number {
  return (index * 1000) / fps;
}

async function runPass(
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
      live.set(entry.node, { ...entry.pose });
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

  const posesNow = (): Map<string, Pose> => {
    syncLive();
    const copy = new Map<string, Pose>();
    for (const [token, pose] of live) copy.set(token.name, { ...pose });
    return copy;
  };

  let nextFrame = 0;
  const drawNextFrame = (): void => {
    const t = frameTime(nextFrame, options.fps);
    clock.to(t);
    lastFrameWritten = syncLive();
    const poses = new Map<string, Pose>();
    for (const [token, pose] of live) poses.set(token.name, { ...pose });
    frames.push({ index: nextFrame, time: t, poses });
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
          if (plan.slow && stepIndex > 0) {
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
              if (left !== undefined && !near(left, step.from))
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

/** The time of each frame that is the first to show one of `times`: a call at a frame's time comes after it. */
function framesShowing(frames: readonly FrameSnapshot[], times: readonly number[]): Set<number> {
  const shown = new Set<number>();
  const waiting = [...times].sort((a, b) => a - b);
  let next = 0;
  for (const frame of frames)
    for (; next < waiting.length; next += 1) {
      const time = waiting[next];
      if (time === undefined || frame.time <= time + TIME_TOLERANCE) break;
      shown.add(frame.time);
    }
  return shown;
}

function keyValue(pose: Pose, key: string): number {
  return pose[key] ?? identity(key);
}

/** A key group: position, turn and scale keys measured together, every other key alone. */
type KeyGroup =
  | { readonly kind: "position" }
  | { readonly kind: "turn" }
  | { readonly kind: "scale" }
  | { readonly kind: "key"; readonly key: string };

/** The group a group name or a pose key belongs to. */
function groupOf(name: string): KeyGroup {
  if (name === "position" || POSITION_KEY_SET.has(name)) return { kind: "position" };
  if (name === "turn" || TURN_KEY_SET.has(name)) return { kind: "turn" };
  if (name === "scale" || SCALE_KEY_SET.has(name)) return { kind: "scale" };
  return { kind: "key", key: name };
}

function groupName(group: KeyGroup): string {
  switch (group.kind) {
    case "position":
    case "turn":
    case "scale":
      return group.kind;
    case "key":
      return group.key;
  }
}

function distanceOver(
  keys: readonly string[],
  a: Pose,
  b: Pose,
  stepKeys: ReadonlySet<string>,
): number {
  let sum = 0;
  for (const key of keys) {
    if (stepKeys.has(key)) continue;
    const d = keyValue(b, key) - keyValue(a, key);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function groupDistance(group: KeyGroup, a: Pose, b: Pose, stepKeys: ReadonlySet<string>): number {
  switch (group.kind) {
    case "position":
      return distanceOver(POSITION_KEYS, a, b, stepKeys);
    case "scale":
      return distanceOver(SCALE_KEYS, a, b, stepKeys);
    case "turn": {
      const pa: Pose = {};
      const pb: Pose = {};
      for (const key of TURN_KEYS) {
        if (stepKeys.has(key)) continue;
        pa[key] = keyValue(a, key);
        pb[key] = keyValue(b, key);
      }
      return turnBetween(pa, pb);
    }
    case "key":
      return distanceOver([group.key], a, b, stepKeys);
  }
}

export function groupsInPoses(poses: readonly Pose[], stepKeys: ReadonlySet<string>): string[] {
  const groups = new Set<string>();
  for (const pose of poses)
    for (const key of Object.keys(pose))
      if (!stepKeys.has(key)) groups.add(groupName(groupOf(key)));
  return [...groups];
}

/** The step below which no default allowance calls a step a jump: 0.01 for opacity, else 0.005, so a
 * reported size never reads 0 at the report's two decimals. */
function jumpFloor(group: KeyGroup): number {
  switch (group.kind) {
    case "position":
    case "turn":
    case "scale":
      return 0.005;
    case "key":
      return group.key === "opacity" ? 0.01 : 0.005;
  }
}

/** Builds the unbroken jump steps for one element and one key group across consecutive poses. */
export function buildMotionJumpSteps(
  poses: readonly Pose[],
  groupNameIn: string,
  options: {
    readonly limit?: number;
    readonly stepKeys?: ReadonlySet<string>;
    readonly distance?: (a: Pose, b: Pose) => number;
  } = {},
): JumpStep[] {
  const first = poses[0];
  if (first === undefined || poses.length < 2) return [];
  const group = groupOf(groupNameIn);
  const stepKeys = options.stepKeys ?? new Set<string>();
  const measure = options.distance ?? ((a: Pose, b: Pose) => groupDistance(group, a, b, stepKeys));
  let allowed = options.limit;
  if (allowed === undefined) {
    let span = 0;
    for (let i = 1; i < poses.length; i += 1) {
      const pose = poses[i];
      if (pose === undefined) continue;
      span = Math.max(span, measure(first, pose));
    }
    allowed = Math.max(0.05 * span, jumpFloor(group));
  }
  const steps: JumpStep[] = [];
  for (let i = 1; i < poses.length; i += 1) {
    const prev = poses[i - 1];
    const next = poses[i];
    if (prev === undefined || next === undefined) continue;
    const hidden =
      groupNameIn !== "opacity" &&
      (keyValue(prev, "opacity") < HIDDEN_OPACITY || keyValue(next, "opacity") < HIDDEN_OPACITY);
    const size = hidden ? 0 : measure(prev, next);
    steps.push({ size, frameLength: 1, allowed });
  }
  return steps;
}

function steppedGroupDistance(
  group: KeyGroup,
  keys: ReadonlySet<string>,
  a: Pose,
  b: Pose,
): number {
  const empty = new Set<string>();
  switch (group.kind) {
    case "position":
      return distanceOver(
        POSITION_KEYS.filter((k) => keys.has(k)),
        a,
        b,
        empty,
      );
    case "scale":
      return distanceOver(
        SCALE_KEYS.filter((k) => keys.has(k)),
        a,
        b,
        empty,
      );
    case "turn": {
      const pa: Pose = {};
      const pb: Pose = {};
      for (const key of TURN_KEYS) {
        if (!keys.has(key)) continue;
        pa[key] = keyValue(a, key);
        pb[key] = keyValue(b, key);
      }
      return turnBetween(pa, pb);
    }
    case "key":
      return distanceOver([group.key], a, b, empty);
  }
}

/** The frame times where an element steps exempt: a grid step of its stepped runs or a `steps` key change. */
function ownExemptFrames(
  pass: PassResult,
  name: string,
  limits: Readonly<Record<string, ElementLimits>> | undefined,
): Set<number> {
  const grids = new Set<number>();
  for (const fpsSet of pass.steppedKeys.get(name)?.values() ?? []) {
    for (const fps of fpsSet) grids.add(fps);
  }
  const stepKeys = limits?.[baseNameOf(name)]?.steps ?? [];
  const times = new Set<number>();
  for (let i = 1; i < pass.frames.length; i += 1) {
    const prev = pass.frames[i - 1];
    const cur = pass.frames[i];
    if (prev === undefined || cur === undefined) continue;
    const a = prev.poses.get(name);
    const b = cur.poses.get(name);
    const gridStep = [...grids].some(
      (fps) => gridIndex(cur.time, fps) !== gridIndex(prev.time, fps),
    );
    const keyStep =
      a !== undefined && b !== undefined && stepKeys.some((k) => keyValue(a, k) !== keyValue(b, k));
    if (gridStep || keyStep) times.add(cur.time);
  }
  return times;
}

/** For each derived element, the frame times where one of its inputs, transitively, steps exempt. */
function splitsOfDerived(
  pass: PassResult,
  limits: Readonly<Record<string, ElementLimits>> | undefined,
): Map<string, Set<number>> {
  const inherited = new Map<string, Set<number>>();
  const exempt = new Map<string, Set<number>>();
  const exemptOf = (name: string, seen: ReadonlySet<string>): Set<number> => {
    const known = exempt.get(name);
    if (known !== undefined) return known;
    const times = ownExemptFrames(pass, name, limits);
    for (const time of inheritedOf(name, seen)) times.add(time);
    exempt.set(name, times);
    return times;
  };
  const inheritedOf = (name: string, seen: ReadonlySet<string>): Set<number> => {
    const known = inherited.get(name);
    if (known !== undefined) return known;
    const times = new Set<number>();
    const inputs = pass.derivedFrom.get(name) ?? [];
    const next = new Set(seen).add(name);
    for (const input of inputs) {
      if (next.has(input)) continue;
      for (const time of exemptOf(input, next)) times.add(time);
    }
    inherited.set(name, times);
    return times;
  };
  for (const name of pass.derivedFrom.keys()) inheritedOf(name, new Set());
  return inherited;
}

/** The steps of a run whose end frame is not in `dropped`, each with that frame's time. */
function keptSteps(
  steps: readonly JumpStep[],
  runTimes: readonly number[],
  dropped: ReadonlySet<number>,
): { steps: JumpStep[]; times: number[] } {
  const kept: JumpStep[] = [];
  const times: number[] = [];
  steps.forEach((step, i) => {
    const time = runTimes[i + 1];
    if (time === undefined || dropped.has(time)) return;
    kept.push(step);
    times.push(time);
  });
  return { steps: kept, times };
}

function collectJumps(
  pass: PassResult,
  passName: string,
  limits: Readonly<Record<string, ElementLimits>> | undefined,
): string[] {
  const elementNames = new Set<string>();
  for (const frame of pass.frames) {
    for (const name of frame.poses.keys()) elementNames.add(name);
  }
  const findings: string[] = [];

  const derivedSplits = splitsOfDerived(pass, limits);
  const leapFrames = framesShowing(
    pass.frames,
    pass.leaps.map((leap) => leap.time),
  );

  for (const name of elementNames) {
    const base = baseNameOf(name);
    const elementLimits = limits?.[base];
    const declaredSteps = new Set<string>(elementLimits?.steps ?? []);

    // Unbroken runs of frames where this element exists, split at its cuts.
    const elementCuts = pass.cuts.get(name) ?? [];
    const dropped = new Set([...(derivedSplits.get(name) ?? []), ...leapFrames]);
    const runs: { poses: Pose[]; times: number[] }[] = [];
    let current: { poses: Pose[]; times: number[] } | undefined;
    for (const frame of pass.frames) {
      const pose = frame.poses.get(name);
      if (pose !== undefined) {
        const lastTime = current?.times.at(-1);
        const cutBetween =
          lastTime !== undefined && elementCuts.some((c) => c > lastTime && c <= frame.time);
        if (current === undefined || cutBetween) {
          current = { poses: [], times: [] };
          runs.push(current);
        }
        current.poses.push(pose);
        current.times.push(frame.time);
      } else {
        current = undefined;
      }
    }

    const allPoses = runs.flatMap((run) => run.poses);
    const steppedByKey = new Map<string, Set<number>>();
    const ownStepped = pass.steppedKeys.get(name);
    if (ownStepped !== undefined) {
      for (const [key, fpsSet] of ownStepped) steppedByKey.set(key, new Set(fpsSet));
    }
    const stepKeys = new Set<string>(declaredSteps);
    for (const key of steppedByKey.keys()) stepKeys.add(key);

    const groups = groupsInPoses(allPoses, stepKeys);

    for (const group of groups) {
      const rawLimit = elementLimits?.[group];
      const limit = typeof rawLimit === "number" ? rawLimit : undefined;
      let count = 0;
      let largest = 0;
      let firstTime = 0;

      for (const run of runs) {
        const { steps, times } = keptSteps(
          buildMotionJumpSteps(
            run.poses,
            group,
            limit === undefined ? { stepKeys } : { limit, stepKeys },
          ),
          run.times,
          dropped,
        );
        const indices = jumpsIn(steps);
        for (const k of indices) {
          const step = steps[k];
          const time = times[k];
          if (step === undefined || time === undefined) continue;
          if (count === 0) firstTime = time;
          count += 1;
          if (step.size > largest) largest = step.size;
        }
      }

      if (count > 0) {
        findings.push(
          `${name} ${group} jumps ${count} ${count === 1 ? "time" : "times"}, the largest ${formatNumber(largest)}, the first at ${Math.round(firstTime)} ms, ${passName} pass`,
        );
      }
    }

    if (steppedByKey.size > 0) {
      const steppedGroups = new Map<
        string,
        { group: string; fpsList: readonly number[]; keys: Set<string> }
      >();
      for (const [key, fpsSet] of steppedByKey) {
        if (declaredSteps.has(key) || fpsSet.size === 0) continue;
        const group = groupName(groupOf(key));
        const fpsList = [...fpsSet].sort((a, b) => a - b);
        const bucketKey = `${group}@${fpsList.join("/")}`;
        let bucket = steppedGroups.get(bucketKey);
        if (bucket === undefined) {
          bucket = { group, fpsList, keys: new Set<string>() };
          steppedGroups.set(bucketKey, bucket);
        }
        bucket.keys.add(key);
      }

      for (const { group: groupStr, fpsList, keys } of steppedGroups.values()) {
        const group = groupOf(groupStr);
        const maxFps = fpsList[fpsList.length - 1] ?? 60;
        const gridLabel = fpsList.join("/");
        const rawLimit = elementLimits?.[groupStr];
        const limit = typeof rawLimit === "number" ? rawLimit : undefined;
        let gridCount = 0;
        let gridLargest = 0;
        let gridFirstTime = 0;
        let otherCount = 0;
        let otherLargest = 0;
        let otherFirstTime = 0;

        for (const run of runs) {
          const distance = (a: Pose, b: Pose) => steppedGroupDistance(group, keys, a, b);
          const allSteps = buildMotionJumpSteps(
            run.poses,
            groupStr,
            limit === undefined ? { distance } : { limit, distance },
          );
          const gridSteps: JumpStep[] = [];
          const gridTimes: number[] = [];
          const otherSteps: JumpStep[] = [];
          const otherTimes: number[] = [];

          for (let i = 0; i < allSteps.length; i += 1) {
            const step = allSteps[i];
            const tPrev = run.times[i];
            const tNext = run.times[i + 1];
            if (step === undefined || tPrev === undefined || tNext === undefined) continue;
            if (dropped.has(tNext)) continue;
            if (fpsList.some((fps) => gridIndex(tNext, fps) !== gridIndex(tPrev, fps))) {
              gridSteps.push({ size: step.size, frameLength: 60 / maxFps, allowed: step.allowed });
              gridTimes.push(tNext);
            } else {
              otherSteps.push(step);
              otherTimes.push(tNext);
            }
          }

          for (const k of jumpsIn(gridSteps)) {
            const step = gridSteps[k];
            const time = gridTimes[k];
            if (step === undefined || time === undefined) continue;
            if (gridCount === 0) gridFirstTime = time;
            gridCount += 1;
            if (step.size > gridLargest) gridLargest = step.size;
          }
          for (const k of jumpsIn(otherSteps)) {
            const step = otherSteps[k];
            const time = otherTimes[k];
            if (step === undefined || time === undefined) continue;
            if (otherCount === 0) otherFirstTime = time;
            otherCount += 1;
            if (step.size > otherLargest) otherLargest = step.size;
          }
        }

        if (gridCount > 0) {
          findings.push(
            `${name} ${groupStr} jumps ${gridCount} ${gridCount === 1 ? "time" : "times"}, the largest ${formatNumber(gridLargest)}, the first at ${Math.round(gridFirstTime)} ms, ${passName} pass on the ${gridLabel} fps grid`,
          );
        }
        if (otherCount > 0) {
          findings.push(
            `${name} ${groupStr} jumps ${otherCount} ${otherCount === 1 ? "time" : "times"}, the largest ${formatNumber(otherLargest)}, the first at ${Math.round(otherFirstTime)} ms, ${passName} pass`,
          );
        }
      }
    }
  }

  return findings;
}

/** The keys that came to change by themselves in a pass with reduced motion, by element. */
function collectReduced(pass: PassResult): string[] {
  const acted = framesShowing(
    pass.frames,
    pass.actions.map((action) => action.time),
  );
  const found = new Map<string, { frames: number; first: number; key: string }>();
  pass.frames.forEach((frame, i) => {
    const before = pass.frames[i - 1];
    if (before === undefined || acted.has(frame.time)) return;
    for (const [name, pose] of frame.poses) {
      const last = before.poses.get(name);
      if (last === undefined || pass.playing.has(name)) continue;
      if (pass.cuts.get(name)?.includes(frame.time) === true) continue;
      const moved = Object.keys(pose).find((key) => key !== "opacity" && pose[key] !== last[key]);
      if (moved === undefined) continue;
      const known = found.get(name);
      if (known === undefined) found.set(name, { frames: 1, first: frame.time, key: moved });
      else known.frames += 1;
    }
  });
  return [...found].map(
    ([name, { frames, first, key }]) =>
      `${name} still moves on ${key} with reduced motion (${frames} ${frames === 1 ? "frame" : "frames"}, first at ${Math.round(first)} ms)`,
  );
}

function leapNotes(passes: readonly PassResult[]): string[] {
  const notes = passes.flatMap((pass) =>
    pass.leaps.map(
      ({ input, left, from }) =>
        `a sweep of "${input}" starts at ${formatNumber(from)} where the script had left it at ${formatNumber(left)}: that frame's jump is the script's and is not counted`,
    ),
  );
  return [...new Set(notes)];
}

/** How far apart two numbers of a key are; a turn that is whole turns away shows the same. */
function apart(key: string, a: number, b: number): number {
  return Math.abs(a - (TURN_KEY_SET.has(key) ? nearestTurn(a, b, 360) : b));
}

function poseDiff(a: Pose, b: Pose): { key: string; diff: number } | undefined {
  const keys = new Set<string>([...Object.keys(a), ...Object.keys(b)]);
  let worst: { key: string; diff: number } | undefined;
  for (const key of keys) {
    const va = keyValue(a, key);
    const vb = keyValue(b, key);
    const diff = apart(key, va, vb);
    if (diff > Math.max(NEAR_TOLERANCE, NEAR_TOLERANCE * Math.abs(vb))) {
      if (worst === undefined || diff > worst.diff) worst = { key, diff };
    }
  }
  return worst;
}

function collectSettledOff(slow: PassResult, overlapping: PassResult): string[] {
  const byElement = new Map<
    string,
    { count: number; largest: number; key: string; missingIn?: string }
  >();
  const bursts = Math.max(slow.burstEnds.length, overlapping.burstEnds.length);

  for (let b = 0; b < bursts; b += 1) {
    const sEnd = slow.burstEnds[b];
    const oEnd = overlapping.burstEnds[b];
    const sMap = sEnd?.poses ?? new Map<string, Pose>();
    const oMap = oEnd?.poses ?? new Map<string, Pose>();
    const names = new Set<string>([...sMap.keys(), ...oMap.keys()]);
    for (const name of names) {
      if (sEnd?.moving.has(name) === true || oEnd?.moving.has(name) === true) continue;
      const sPose = sMap.get(name);
      const oPose = oMap.get(name);
      if (sPose === undefined || oPose === undefined) {
        const missingIn = oPose === undefined ? "overlapping" : "slow";
        const prev = byElement.get(name);
        byElement.set(name, {
          count: (prev?.count ?? 0) + 1,
          largest: prev?.largest ?? 0,
          key: prev?.key ?? "",
          missingIn,
        });
        continue;
      }
      const diff = poseDiff(oPose, sPose);
      if (diff !== undefined) {
        const prev = byElement.get(name);
        const largest = Math.max(prev?.largest ?? 0, diff.diff);
        byElement.set(name, {
          count: (prev?.count ?? 0) + 1,
          largest,
          key: diff.diff >= (prev?.largest ?? 0) ? diff.key : (prev?.key ?? diff.key),
        });
      }
    }
  }

  const findings: string[] = [];
  for (const [name, info] of byElement) {
    if (info.missingIn !== undefined) {
      findings.push(`${name} settled off: missing in ${info.missingIn} pass`);
    } else {
      findings.push(
        `${name} settled off on ${info.key} (${info.count} ${info.count === 1 ? "burst" : "bursts"}, largest ${formatNumber(info.largest)})`,
      );
    }
  }
  return findings;
}

function collectFrameRate(overlapping: PassResult, halfRate: PassResult): string[] {
  const byElement = new Map<
    string,
    { count: number; largest: number; firstTime: number; key: string; missingIn?: string }
  >();
  const sharedCount = Math.min(
    Math.floor((overlapping.frames.length + 1) / 2),
    halfRate.frames.length,
  );

  for (let m = 0; m < sharedCount; m += 1) {
    const f60 = overlapping.frames[m * 2];
    const f30 = halfRate.frames[m];
    if (f60 === undefined || f30 === undefined) continue;
    const names = new Set<string>([...f60.poses.keys(), ...f30.poses.keys()]);
    for (const name of names) {
      const p60 = f60.poses.get(name);
      const p30 = f30.poses.get(name);
      if (p60 === undefined || p30 === undefined) {
        const prev = byElement.get(name);
        byElement.set(name, {
          count: (prev?.count ?? 0) + 1,
          largest: prev?.largest ?? 0,
          firstTime: prev?.firstTime ?? f60.time,
          key: prev?.key ?? "",
          missingIn: p30 === undefined ? "half-rate" : "overlapping",
        });
        continue;
      }
      const diff = poseDiff(p30, p60);
      if (diff !== undefined) {
        const prev = byElement.get(name);
        const largest = Math.max(prev?.largest ?? 0, diff.diff);
        byElement.set(name, {
          count: (prev?.count ?? 0) + 1,
          largest,
          firstTime: prev?.firstTime ?? f60.time,
          key: diff.diff >= (prev?.largest ?? 0) ? diff.key : (prev?.key ?? diff.key),
        });
      }
    }
  }

  const findings: string[] = [];
  for (const [name, info] of byElement) {
    if (info.missingIn !== undefined) {
      findings.push(
        `${name} differs at half rate: missing in ${info.missingIn} pass at ${Math.round(info.firstTime)} ms`,
      );
    } else {
      findings.push(
        `${name} differs at half rate on ${info.key} (${info.count} ${info.count === 1 ? "frame" : "frames"}, largest ${formatNumber(info.largest)}, first at ${Math.round(info.firstTime)} ms)`,
      );
    }
  }
  return findings;
}

/** Runs a motion module through slow, overlapping and half-rate passes and reports findings. */
export async function checkMotion(modulePath: string, script: MotionScript): Promise<MotionReport> {
  const { bursts, settle } = script;
  const slow = await runPass(
    modulePath,
    { kind: "script", bursts, slow: true, settle },
    { fps: 60, recordProbes: false },
  );
  const overlapping = await runPass(
    modulePath,
    { kind: "script", bursts, slow: false, settle },
    { fps: 60, recordProbes: true },
  );
  const replayed: PassPlan = {
    kind: "calls",
    actions: overlapping.actions,
    burstEndTimes: overlapping.burstEndTimes,
  };
  const halfRate = await runPass(modulePath, replayed, { fps: 30, recordProbes: false });
  const still =
    script.reduced === true
      ? await runPass(modulePath, replayed, { fps: 60, recordProbes: false, reduced: true })
      : undefined;

  const errorSet = new Set<string>([
    ...slow.errors,
    ...overlapping.errors,
    ...halfRate.errors,
    ...(still?.errors ?? []),
  ]);

  if (script.limits !== undefined && errorSet.size === 0) {
    for (const limitName of Object.keys(script.limits)) {
      if (
        !slow.seenBaseNames.has(limitName) &&
        !overlapping.seenBaseNames.has(limitName) &&
        !halfRate.seenBaseNames.has(limitName)
      ) {
        errorSet.add(`limits names "${limitName}", which matched no element in any pass`);
      }
    }
  }

  const errors = [...errorSet];
  const jumps = [
    ...collectJumps(slow, "slow", script.limits),
    ...collectJumps(overlapping, "overlapping", script.limits),
  ];
  const settledOff = collectSettledOff(slow, overlapping);
  const frameRate = collectFrameRate(overlapping, halfRate);
  const stillMoving = [...new Set([...slow.stillMoving, ...overlapping.stillMoving])];
  const reduced = still === undefined ? [] : collectReduced(still);

  return {
    clean:
      errors.length === 0 &&
      jumps.length === 0 &&
      settledOff.length === 0 &&
      frameRate.length === 0 &&
      reduced.length === 0,
    jumps,
    settledOff,
    frameRate,
    errors,
    stillMoving,
    reduced,
    notes: leapNotes([slow, overlapping]),
    probes: overlapping.probes,
    runs: overlapping.runs,
  };
}
