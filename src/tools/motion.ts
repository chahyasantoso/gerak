import type { Pose, RunInfo } from "../core/index.ts";
import { collectFrameRate, collectJumps, collectSettledOff, leapNotes } from "./motion-findings.ts";
import { workApart } from "./motion-jobs.ts";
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

/** Runs a motion module through slow, overlapping, half-rate and reduced passes and reports findings. */
export async function checkMotion(modulePath: string, script: MotionScript): Promise<MotionReport> {
  const { bursts, settle, limits } = script;
  const slowDone = workApart({ kind: "slow", modulePath, script });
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
  const reducedDone =
    script.reduced === true
      ? workApart({ kind: "reduced", modulePath, plan: replayed })
      : undefined;
  const halfRate = await runPass(modulePath, replayed, { fps: 30, recordProbes: false });
  const frameRate = collectFrameRate(overlapping, halfRate);
  const overlappingJumps = collectJumps(overlapping, "overlapping", limits);
  const slow = await slowDone;
  const reduced = await reducedDone;

  const errors = new Set<string>([
    ...slow.errors,
    ...overlapping.errors,
    ...halfRate.errors,
    ...(reduced?.errors ?? []),
  ]);
  if (limits !== undefined && errors.size === 0) {
    const passes = [slow, overlapping, halfRate];
    for (const name of Object.keys(limits))
      if (!passes.some((pass) => pass.seenBaseNames.has(name)))
        errors.add(`limits names "${name}", which matched no element in any pass`);
  }

  const found = {
    jumps: [...slow.findings, ...overlappingJumps],
    settledOff: collectSettledOff(slow.burstEnds, overlapping.burstEnds),
    frameRate,
    errors: [...errors],
    reduced: reduced?.findings ?? [],
  };
  return {
    clean: Object.values(found).every((findings) => findings.length === 0),
    ...found,
    stillMoving: [...new Set([...slow.stillMoving, ...overlapping.stillMoving])],
    notes: leapNotes([...slow.leaps, ...overlapping.leaps]),
    probes: overlapping.probes,
    runs: overlapping.runs,
  };
}
