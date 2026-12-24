import { HIDDEN_OPACITY } from "../core/reader.ts";
import { identity, type Pose } from "../core/index.ts";
import { nearestTurn } from "../moves/math/numbers.ts";
import { gridIndex } from "../moves/stepped.ts";
import { jumpsIn, type JumpStep } from "./jumps.ts";
import {
  NEAR_TOLERANCE,
  TIME_TOLERANCE,
  type BurstEnd,
  type FrameSnapshot,
  type Leap,
  type PassResult,
} from "./motion-pass.ts";
import type { ElementLimits } from "./motion-script.ts";
import { turnBetween } from "./turn.ts";

const POSITION_KEYS = ["x", "y", "z", "depth"] as const;
const TURN_KEYS = ["rotate", "rotateX", "rotateY"] as const;
const SCALE_KEYS = ["scale", "scaleX", "scaleY", "scaleZ"] as const;

const POSITION_KEY_SET = new Set<string>(POSITION_KEYS);
const TURN_KEY_SET = new Set<string>(TURN_KEYS);
const SCALE_KEY_SET = new Set<string>(SCALE_KEYS);

function baseNameOf(name: string): string {
  return name.replace(/#\d+$/, "");
}

export function formatNumber(n: number): string {
  return Number(n.toFixed(2)).toString();
}

/** ms after a leap in which a smoothed input is still on its way there. */
const LEAP_LASTS = 500;

/** Whether `time` is in or shortly after a leap of the script, whose jumps say nothing of the motion. */
function leapt(leaps: readonly Leap[], time: number): boolean {
  return leaps.some((leap) => time > leap.time && time <= leap.time + LEAP_LASTS);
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
  poses.forEach((pose, i) => {
    if (pose === poses[i - 1]) return;
    for (const key of Object.keys(pose))
      if (!stepKeys.has(key)) groups.add(groupName(groupOf(key)));
  });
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
  const distance = options.distance ?? ((a: Pose, b: Pose) => groupDistance(group, a, b, stepKeys));
  // An element at rest keeps its pose object from frame to frame.
  const measure = (a: Pose, b: Pose): number => (a === b ? 0 : distance(a, b));
  let allowed = options.limit;
  if (allowed === undefined) {
    let span = 0;
    for (let i = 1; i < poses.length; i += 1) {
      const pose = poses[i];
      if (pose === undefined || pose === poses[i - 1]) continue;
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

export function collectJumps(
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

  for (const name of elementNames) {
    const base = baseNameOf(name);
    const elementLimits = limits?.[base];
    const declaredSteps = new Set<string>(elementLimits?.steps ?? []);

    // Unbroken runs of frames where this element exists, split at its cuts.
    const cutFrames = new Set(pass.cuts.get(name));
    const dropped = derivedSplits.get(name) ?? new Set<number>();
    const runs: { poses: Pose[]; times: number[] }[] = [];
    let current: { poses: Pose[]; times: number[] } | undefined;
    for (const frame of pass.frames) {
      const pose = frame.poses.get(name);
      if (pose !== undefined) {
        if (current === undefined || cutFrames.has(frame.time)) {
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
          if (step === undefined || time === undefined || leapt(pass.leaps, time)) continue;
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
            if (step === undefined || time === undefined || leapt(pass.leaps, time)) continue;
            if (gridCount === 0) gridFirstTime = time;
            gridCount += 1;
            if (step.size > gridLargest) gridLargest = step.size;
          }
          for (const k of jumpsIn(otherSteps)) {
            const step = otherSteps[k];
            const time = otherTimes[k];
            if (step === undefined || time === undefined || leapt(pass.leaps, time)) continue;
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
export function collectReduced(pass: PassResult): string[] {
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

export function leapNotes(leaps: readonly Leap[]): string[] {
  const notes = leaps.map(
    ({ input, left, from }) =>
      `a sweep of "${input}" starts at ${formatNumber(from)} where the script had left it at ${formatNumber(left)}: jumps in the ${LEAP_LASTS} ms after it are the script's and are not counted`,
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

export function collectSettledOff(
  slow: readonly BurstEnd[],
  overlapping: readonly BurstEnd[],
): string[] {
  const byElement = new Map<
    string,
    { count: number; largest: number; key: string; missingIn?: string }
  >();
  const bursts = Math.max(slow.length, overlapping.length);

  for (let b = 0; b < bursts; b += 1) {
    const sEnd = slow[b];
    const oEnd = overlapping[b];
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

export function collectFrameRate(overlapping: PassResult, halfRate: PassResult): string[] {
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
