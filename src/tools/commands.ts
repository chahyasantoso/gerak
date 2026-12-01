import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  contactSheet,
  differences,
  frameCount,
  jumps,
  launch,
  realSession,
  render,
  virtualSession,
  type Jump,
  type Script,
  type Session,
} from "./page.ts";
import { serve, type Served } from "./serve.ts";
import type { Browser } from "playwright-core";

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
      if (typeof selector !== "string" || typeof wait !== "number" || !(wait >= 0))
        throw new TypeError("gerak: a click is [selector, ms], with ms 0 or more");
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
  /** The most followed elements any frame showed; a check that followed none is not clean. */
  readonly followed: number;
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
    followed: Math.max(0, ...session.frames.map((frame) => Object.keys(frame.seen).length)),
    pageErrors: session.errors,
    jumps: found.length,
    jumpsStaying: found.filter((jump) => !jump.leaving).length,
    worst: [...found].sort((a, b) => b.px - a.px).slice(0, 8),
    settledOff,
  };
}

function cleanOf(report: SessionReport): boolean {
  return (
    report.followed > 0 &&
    report.pageErrors.length === 0 &&
    report.jumpsStaying === 0 &&
    report.settledOff.length === 0
  );
}

/** Serves `root`, opens Chromium, and hands both to `use`; closes them however `use` ends. */
async function withBrowser<T>(
  root: string,
  use: (browser: Browser, served: Served) => Promise<T>,
  deterministic = false,
): Promise<T> {
  const served = await serve(root);
  let browser: Browser | undefined;
  try {
    browser = await launch(deterministic);
    return await use(browser, served);
  } finally {
    await browser?.close();
    await served.close();
  }
}

/** Plays the script in a real browser twice, slow and overlapping: clean when no followed element
 * jumps, no page error happens, and the overlapping clicks settle where the slow ones did. */
export function checkPage(root: string, path: string, script: Script): Promise<CheckReport> {
  return withBrowser(root, async (browser, served) => {
    const url = new URL(path, served.url).href;
    const [reference, fast] = await Promise.all([
      realSession(browser, url, script, true),
      realSession(browser, url, script, false),
    ]);
    const slow = summary(reference, script);
    const overlapping = summary(fast, script, reference);
    return { clean: cleanOf(slow) && cleanOf(overlapping), slow, overlapping };
  });
}

export interface ReplayReport {
  readonly same: boolean;
  readonly frames: number;
  readonly differences: readonly string[];
}

/** Plays the script on virtual time twice at 60 fps and once at 30 fps: the same clicks at the same
 * times must place every followed element the same at every shared frame. */
export function replayPage(root: string, path: string, script: Script): Promise<ReplayReport> {
  return withBrowser(root, async (browser, served) => {
    const url = new URL(path, served.url).href;
    const [first, again, half] = await Promise.all([
      virtualSession(browser, url, script, 60),
      virtualSession(browser, url, script, 60),
      virtualSession(browser, url, script, 30),
    ]);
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
    if (again.frames.length !== first.frames.length)
      found.push(
        `the second run drew ${again.frames.length} frames, the first ${first.frames.length}`,
      );
    for (const errors of [first.errors, again.errors, half.errors])
      for (const error of errors) found.push(`page error: ${error}`);
    const followed = Math.max(0, ...first.frames.map((frame) => Object.keys(frame.seen).length));
    if (followed === 0) found.push(`no frame showed an element matching ${script.track}`);
    return {
      same: found.length === 0,
      frames: first.frames.length,
      differences: found.slice(0, 20),
    };
  });
}

export interface RenderReport {
  readonly clean: boolean;
  readonly frames: number;
  readonly pageErrors: readonly string[];
  readonly verified: boolean;
  readonly same: boolean;
  readonly looped?: boolean;
  readonly differences: readonly string[];
  readonly sheet?: string;
}

function sampleIndices(count: number, max = 9): Set<number> {
  if (count <= max) return new Set(Array.from({ length: count }, (_, i) => i));
  return new Set(Array.from({ length: max }, (_, i) => Math.round((i * (count - 1)) / (max - 1))));
}

/** Renders the page on virtual time into numbered PNG files in `out`, optionally verifying
 * determinism, loop closure, and writing a contact sheet; returns the report. */
export async function renderPage(
  root: string,
  path: string,
  options: {
    readonly ms: number;
    readonly fps: number;
    readonly out: string;
    readonly width: number;
    readonly height: number;
    readonly verify?: boolean;
    readonly loop?: boolean;
    readonly sheet?: string;
  },
): Promise<RenderReport> {
  await mkdir(options.out, { recursive: true });
  return withBrowser(
    root,
    async (browser, served) => {
      const url = new URL(path, served.url).href;
      const count = frameCount(options.ms, options.fps);
      const pickedSet = options.sheet === undefined ? new Set<number>() : sampleIndices(count);
      const picked: { readonly index: number; readonly ms: number; readonly png: Buffer }[] = [];
      const hashes: string[] = [];
      const verified = options.verify === true;
      const checkLoop = options.loop === true;
      let firstHash: string | undefined;
      let lastHash: string | undefined;
      const first = await render(browser, url, options, async (index, png) => {
        const needsHash = verified || (checkLoop && (index === 0 || index === count - 1));
        const hash = needsHash ? createHash("sha256").update(png).digest("hex") : undefined;
        if (verified && hash !== undefined) hashes.push(hash);
        if (index === 0 && hash !== undefined) firstHash = hash;
        if (index === count - 1 && hash !== undefined) lastHash = hash;
        if (pickedSet.has(index))
          picked.push({ index, ms: Math.round((index * 1000) / options.fps), png });
        await writeFile(join(options.out, `frame-${String(index).padStart(5, "0")}.png`), png);
      });
      if (options.sheet !== undefined && picked.length > 0) {
        const sheetPng = await contactSheet(browser, picked, options.width, options.height);
        await mkdir(dirname(options.sheet), { recursive: true });
        await writeFile(options.sheet, sheetPng);
      }
      const pageErrors = [...first.errors];
      const verifyDifferences: string[] = [];
      if (verified) {
        let secondCount = 0;
        const second = await render(browser, url, options, async (index, png) => {
          secondCount += 1;
          const nextHash = createHash("sha256").update(png).digest("hex");
          if (index >= hashes.length)
            verifyDifferences.push(`frame ${index} is extra on the second render`);
          else if (hashes[index] !== nextHash)
            verifyDifferences.push(`frame ${index} differed on the second render`);
        });
        if (secondCount !== first.frames)
          verifyDifferences.push(
            `the second render drew ${secondCount} frames, the first ${first.frames}`,
          );
        pageErrors.push(...second.errors);
      }
      const same = verifyDifferences.length === 0;
      const loopDifferences: string[] = [];
      const looped = count >= 2 && firstHash !== undefined && firstHash === lastHash;
      if (checkLoop && !looped) {
        loopDifferences.push(
          count < 2
            ? "loop check requires at least 2 frames"
            : `frame 0 and final frame ${count - 1} differed`,
        );
      }
      const differences = [...verifyDifferences, ...loopDifferences];
      const clean = pageErrors.length === 0 && (!verified || same) && (!checkLoop || looped);
      const report: { -readonly [K in keyof RenderReport]: RenderReport[K] } = {
        clean,
        frames: first.frames,
        pageErrors,
        verified,
        same,
        differences: differences.slice(0, 20),
      };
      if (checkLoop) report.looped = looped;
      if (options.sheet !== undefined) report.sheet = options.sheet;
      return report;
    },
    true,
  );
}

export async function readScript(file: string): Promise<Script> {
  return parseScript(await readFile(file, "utf8"));
}
