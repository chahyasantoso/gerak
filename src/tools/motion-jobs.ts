import { Worker } from "node:worker_threads";
import { collectJumps, collectReduced } from "./motion-findings.ts";
import { runPass, type PassPlan, type PassResult } from "./motion-pass.ts";
import type { ElementLimits, MotionScript } from "./motion-script.ts";

/** A pass whose frames nothing else needs, so a thread of its own can play and judge it. */
export type Job =
  | {
      readonly kind: "slow";
      readonly modulePath: string;
      readonly script: MotionScript;
    }
  | {
      readonly kind: "reduced";
      readonly modulePath: string;
      readonly plan: PassPlan;
    };

/** What a job found, and of its pass only what does not grow with its frames. */
export interface JobResult
  extends Pick<PassResult, "burstEnds" | "errors" | "leaps" | "seenBaseNames" | "stillMoving"> {
  readonly findings: readonly string[];
}

function judged(pass: PassResult, findings: readonly string[]): JobResult {
  const { burstEnds, errors, leaps, seenBaseNames, stillMoving } = pass;
  return { burstEnds, errors, leaps, seenBaseNames, stillMoving, findings };
}

/** Plays and judges a job's pass in this thread. */
export async function work(job: Job): Promise<JobResult> {
  switch (job.kind) {
    case "slow": {
      const { bursts, settle, limits } = job.script;
      const pass = await runPass(
        job.modulePath,
        { kind: "script", bursts, slow: true, settle },
        { fps: 60, recordProbes: false },
      );
      return judged(pass, collectJumps(pass, "slow", limits));
    }
    case "reduced": {
      const pass = await runPass(job.modulePath, job.plan, {
        fps: 60,
        recordProbes: false,
        reduced: true,
      });
      return judged(pass, collectReduced(pass));
    }
  }
}

/** The worker's file beside this one, which ends as this one does: `.ts` in the sources, `.js` once built. */
const WORKER = new URL(import.meta.url.replace(/motion-jobs(\.[jt]s).*$/, "motion-worker$1"));

/** Plays and judges a job's pass in a thread of its own. A thread that ends with no answer is an error of the pass. */
export function workApart(job: Job): Promise<JobResult> {
  return new Promise((resolve) => {
    const stopped = (why: string): void => {
      resolve({
        burstEnds: [],
        errors: [`the ${job.kind} pass stopped: ${why}`],
        leaps: [],
        seenBaseNames: new Set(),
        stillMoving: [],
        findings: [],
      });
    };
    const worker = new Worker(WORKER, { workerData: job });
    worker.once("message", (result: JobResult) => {
      resolve(result);
    });
    worker.once("error", (error) => {
      stopped(error instanceof Error ? error.message : String(error));
    });
    worker.once("exit", (code) => {
      stopped(`its thread ended with code ${code}`);
    });
  });
}
