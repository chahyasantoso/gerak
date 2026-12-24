import type { Pose, RunInfo } from "../core/index.ts";
import {
  collectFrameRate,
  collectJumps,
  collectReduced,
  collectSettledOff,
  leapNotes,
} from "./motion-findings.ts";
import { runPass, type PassPlan } from "./motion-pass.ts";
import type { MotionScript } from "./motion-script.ts";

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
