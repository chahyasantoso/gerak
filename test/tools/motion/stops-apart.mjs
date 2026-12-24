import { isMainThread } from "node:worker_threads";

/** Ends its thread when the check loads it in one of its own. */
export default function motion() {
  if (!isMainThread) process.exit(3);
  return {};
}
