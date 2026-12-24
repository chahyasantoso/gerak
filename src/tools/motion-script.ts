/** ms a script waits at most for rest between two slow steps and at a burst's end, unless it says. */
const DEFAULT_SETTLE = 3000;

/** What a script step does, `after` ms after the step before: an input called once, an input swept every 1/60 s
 * from `from` to `to` over `ms`, or a probe of every pose. */
type StepAction =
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

export type MotionStep = StepAction & {
  /** Whether it goes on from the step before in one gesture, so that no pass waits between the two. */
  readonly joined: boolean;
};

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

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** The steps of one entry of a burst: one, or those of a gesture. */
function parseEntry(raw: unknown, where: string): MotionStep[] {
  if (!isRecord(raw) || !("gesture" in raw)) return [{ ...parseStep(raw, where), joined: false }];
  const { gesture, after = 0, ...rest } = raw;
  if (!Array.isArray(gesture) || gesture.length === 0)
    throw new TypeError(`${where}.gesture must be a list of steps`);
  if (Object.keys(rest).length > 0)
    throw new TypeError(`${where} must have only "gesture" and "after"`);
  if (!isNonNegativeFinite(after))
    throw new TypeError(`${where}.after must be a non-negative finite number`);
  return gesture.map((item: unknown, i) => {
    const step = parseStep(item, `${where}.gesture[${i}]`);
    return i === 0
      ? { ...step, after: step.after + after, joined: false }
      : { ...step, joined: true };
  });
}

function parseStep(raw: unknown, where: string): StepAction {
  if (!isRecord(raw)) throw new TypeError(`${where} must be an object`);
  const hasCall = "call" in raw;
  const hasSweep = "sweep" in raw;
  const hasProbe = "probe" in raw;
  const kinds = Number(hasCall) + Number(hasSweep) + Number(hasProbe);
  if (kinds !== 1)
    throw new TypeError(`${where} must have exactly one of "call", "sweep", "probe" or "gesture"`);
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
    return burst.flatMap((entry: unknown, i: number) =>
      parseEntry(entry, `bursts[${burstIndex}][${i}]`),
    );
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
