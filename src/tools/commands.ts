import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  differences,
  jumps,
  launch,
  realSession,
  render,
  virtualSession,
  type Jump,
  type Script,
  type Session,
} from "./page.ts";
import { serve } from "./serve.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function optionalNumber(value: unknown, field: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new TypeError(`gerak: the script's ${field} must be a number`);
  return value;
}

/** Reads a click script from JSON, refusing one that does not have the script's shape. */
export function parseScript(text: string): Script {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value)) throw new TypeError("gerak: a script is a JSON object");
  const { track, name, leaving, bursts } = value;
  if (typeof track !== "string" || typeof name !== "string")
    throw new TypeError("gerak: a script names `track` and `name` as strings");
  if (leaving !== undefined && typeof leaving !== "string")
    throw new TypeError("gerak: the script's `leaving` is a string");
  if (!Array.isArray(bursts)) throw new TypeError("gerak: the script's `bursts` is a list");
  const parsed: (readonly [string, number])[][] = bursts.map((burst: unknown) => {
    if (!Array.isArray(burst)) throw new TypeError("gerak: each burst is a list of clicks");
    return burst.map((click: unknown): readonly [string, number] => {
      if (!Array.isArray(click)) throw new TypeError("gerak: a click is [selector, ms]");
      const [selector, wait] = click;
      if (typeof selector !== "string" || typeof wait !== "number")
        throw new TypeError("gerak: a click is [selector, ms]");
      return [selector, wait];
    });
  });
  const script: { -readonly [K in keyof Script]: Script[K] } = { track, name, bursts: parsed };
  if (leaving !== undefined) script.leaving = leaving;
  const settle = optionalNumber(value.settle, "settle");
  const jump = optionalNumber(value.jump, "jump");
  const near = optionalNumber(value.near, "near");
  if (settle !== undefined) script.settle = settle;
  if (jump !== undefined) script.jump = jump;
  if (near !== undefined) script.near = near;
  return script;
}

export interface SessionReport {
  readonly frames: number;
  readonly pageErrors: readonly string[];
  readonly jumps: number;
  readonly jumpsStaying: number;
  readonly worst: readonly Jump[];
  readonly settledOff: readonly string[];
}

export interface CheckReport {
  readonly clean: boolean;
  readonly slow: SessionReport;
  readonly overlapping: SessionReport;
}

function summary(session: Session, script: Script, reference?: Session): SessionReport {
  const found = jumps(session.frames, script.jump ?? 40);
  const near = script.near ?? 8;
  const settledOff =
    reference === undefined
      ? []
      : session.settled.flatMap((seen, burst) =>
          differences(seen, reference.settled[burst] ?? {}, near).map(
            (d) => `burst ${burst}: ${d}`,
          ),
        );
  return {
    frames: session.frames.length,
    pageErrors: session.errors,
    jumps: found.length,
    jumpsStaying: found.filter((jump) => !jump.leaving).length,
    worst: [...found].sort((a, b) => b.px - a.px).slice(0, 8),
    settledOff,
  };
}

function cleanOf(report: SessionReport): boolean {
  return (
    report.pageErrors.length === 0 && report.jumpsStaying === 0 && report.settledOff.length === 0
  );
}

/** Plays the script in a real browser twice, slow and overlapping: clean when no followed element
 * jumps, no page error happens, and the overlapping clicks settle where the slow ones did. */
export async function checkPage(root: string, path: string, script: Script): Promise<CheckReport> {
  const served = await serve(root);
  const browser = await launch();
  try {
    const url = new URL(path, served.url).href;
    const reference = await realSession(browser, url, script, true);
    const fast = await realSession(browser, url, script, false);
    const slow = summary(reference, script);
    const overlapping = summary(fast, script, reference);
    return { clean: cleanOf(slow) && cleanOf(overlapping), slow, overlapping };
  } finally {
    await browser.close();
    await served.close();
  }
}

export interface ReplayReport {
  readonly same: boolean;
  readonly frames: number;
  readonly differences: readonly string[];
}

/** Plays the script on virtual time twice at 60 fps and once at 30 fps: the same clicks at the same
 * times must place every followed element the same at every shared frame. */
export async function replayPage(
  root: string,
  path: string,
  script: Script,
): Promise<ReplayReport> {
  const served = await serve(root);
  const browser = await launch();
  try {
    const url = new URL(path, served.url).href;
    const first = await virtualSession(browser, url, script, 60);
    const again = await virtualSession(browser, url, script, 60);
    const half = await virtualSession(browser, url, script, 30);
    const found: string[] = [];
    first.frames.forEach((frame, i) => {
      const other = again.frames[i];
      if (other === undefined) found.push(`frame ${i} is missing on the second run`);
      else
        for (const d of differences(other.seen, frame.seen, 0))
          found.push(`frame ${i} at ${Math.round(frame.t)} ms, second run: ${d}`);
      const shared = i % 2 === 1 ? half.frames[(i - 1) / 2] : undefined;
      if (shared !== undefined)
        for (const d of differences(shared.seen, frame.seen, 0.5))
          found.push(`frame ${i} at ${Math.round(frame.t)} ms, at 30 fps: ${d}`);
    });
    for (const errors of [first.errors, again.errors, half.errors])
      for (const error of errors) found.push(`page error: ${error}`);
    return {
      same: found.length === 0,
      frames: first.frames.length,
      differences: found.slice(0, 20),
    };
  } finally {
    await browser.close();
    await served.close();
  }
}

/** Renders the page on virtual time into numbered PNG files in `out`; returns how many. */
export async function renderPage(
  root: string,
  path: string,
  options: {
    readonly ms: number;
    readonly fps: number;
    readonly out: string;
    readonly width: number;
    readonly height: number;
  },
): Promise<number> {
  await mkdir(options.out, { recursive: true });
  const served = await serve(root);
  const browser = await launch();
  try {
    return await render(browser, new URL(path, served.url).href, options, (index, png) =>
      writeFile(join(options.out, `frame-${String(index).padStart(5, "0")}.png`), png),
    );
  } finally {
    await browser.close();
    await served.close();
  }
}

export async function readScript(file: string): Promise<Script> {
  return parseScript(await readFile(file, "utf8"));
}
