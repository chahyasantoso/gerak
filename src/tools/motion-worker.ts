import { parentPort, workerData } from "node:worker_threads";
import { work, type Job } from "./motion-jobs.ts";

const job: Job = workerData;
parentPort?.postMessage(await work(job));
