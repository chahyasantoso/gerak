import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  contactSheet,
  DEFAULT_VIEWPORT,
  differences,
  frameCount,
  jumps,
  launch,
  realSession,
  render,
  virtualSession,
  type Jump,
  followOf,
  type ProbeEntry,
  type Script,
  type Session,
  type Shot,
  type Step,
  type Viewport,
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

function nonNegative(value: unknown, field: string, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    throw new TypeError(`gerak: a step's ${field} must be a number 0 or more`);
  return value;
}

function parseStep(step: unknown): Step {
  if (Array.isArray(step)) {
    const [selector, wait] = step;
    if (
      typeof selector !== "string" ||
      typeof wait !== "number" ||
      !Number.isFinite(wait) ||
      wait < 0
    )
      throw new TypeError("gerak: a click is [selector, ms], with ms 0 or more");
    return { kind: "click", selector, after: wait };
  }
  if (!isRecord(step)) throw new TypeError("gerak: a step is [selector, ms] or a step object");
  const kinds = (["click", "hover", "scroll", "probe", "frame"] as const).filter(
    (k) => step[k] !== undefined,
  );
  const [kind] = kinds;
  if (kind === undefined || kinds.length !== 1)
    throw new TypeError(
      "gerak: a step object must name exactly one of click, hover, scroll, probe, or frame",
    );
  const after = nonNegative(step.after, "after", 0);
  switch (kind) {
    case "click":
    case "hover": {
      const selector = step[kind];
      if (typeof selector !== "string")
        throw new TypeError(`gerak: a ${kind} step's selector must be a string`);
      return { kind, selector, after };
    }
    case "scroll": {
      const to = step.scroll;
      if (typeof to !== "number" || !Number.isFinite(to) || to < 0 || to > 1)
        throw new TypeError("gerak: a scroll step's share must be a number between 0 and 1");
      const ms = nonNegative(step.ms, "ms", 1000);
      return { kind, to, after, ms };
    }
    case "probe":
    case "frame": {
      const label = step[kind];
      if (typeof label !== "string" || label.length === 0)
        throw new TypeError(`gerak: a ${kind} step's label must be a non-empty string`);
      return { kind, label, after };
    }
  }
}

/** A list of non-empty node names, or `undefined` when not given. */
function nameList(value: unknown, key: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (
    !Array.isArray(value) ||
    value.some((entry: unknown) => typeof entry !== "string" || entry.length === 0)
  )
    throw new TypeError(`gerak: the script's \`${key}\` is a list of non-empty node names`);
  return value.filter((entry): entry is string => typeof entry === "string");
}

/** Reads a script from JSON, refusing one that does not have the script's shape. */
export function parseScript(text: string): Script {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value)) throw new TypeError("gerak: a script is a JSON object");
  const { track, name, leaving, follow, three, bursts } = value;
  const hasDom = track !== undefined || name !== undefined;
  if (hasDom && (typeof track !== "string" || typeof name !== "string"))
    throw new TypeError("gerak: a script names both `track` and `name` as strings, or neither");
  if (leaving !== undefined && typeof leaving !== "string")
    throw new TypeError("gerak: the script's `leaving` is a string");
  const parsedFollow = nameList(follow, "follow");
  const parsedThree = nameList(three, "three");
  const merged = [...new Set([...(parsedFollow ?? []), ...(parsedThree ?? [])])];
  if (!hasDom && merged.length === 0)
    throw new TypeError("gerak: a script names `track` and `name`, or a non-empty `follow` list");
  if (!Array.isArray(bursts)) throw new TypeError("gerak: the script's `bursts` is a list");
  const parsed: Step[][] = bursts.map((burst: unknown) => {
    if (!Array.isArray(burst)) throw new TypeError("gerak: each burst is a list of steps");
    return burst.map(parseStep);
  });
  const probeLabels = new Set<string>();
  const frameLabels = new Set<string>();
  for (const burst of parsed) {
    for (const step of burst) {
      if (step.kind === "probe") {
        if (probeLabels.has(step.label))
          throw new TypeError(`gerak: repeated probe label ${JSON.stringify(step.label)}`);
        probeLabels.add(step.label);
      } else if (step.kind === "frame") {
        if (frameLabels.has(step.label))
          throw new TypeError(`gerak: repeated frame label ${JSON.stringify(step.label)}`);
        frameLabels.add(step.label);
      }
    }
  }
  const script: { -readonly [K in keyof Script]: Script[K] } = { bursts: parsed };
  if (typeof track === "string" && typeof name === "string") {
    script.track = track;
    script.name = name;
  }
  if (leaving !== undefined) script.leaving = leaving;
  if (parsedThree !== undefined) script.three = parsedThree;
  if (parsedFollow !== undefined || parsedThree !== undefined) script.follow = merged;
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
  readonly longestGap: number;
  readonly idleFrames: number;
}

export interface CheckReport {
  readonly clean: boolean;
  readonly slow: SessionReport;
  readonly overlapping: SessionReport;
  readonly probes?: Readonly<Record<string, Readonly<Record<string, ProbeEntry>>>>;
  readonly probeErrors?: readonly string[];
  readonly sheet?: string;
}

export interface SizedReport<R> {
  readonly clean: boolean;
  readonly sizes: Readonly<Record<string, R>>;
  readonly sheet?: string;
}

function longestFrameGap(frames: readonly { readonly t: number }[]): number {
  let longest = 0;
  for (let i = 1; i < frames.length; i += 1) {
    const before = frames[i - 1];
    const after = frames[i];
    if (before !== undefined && after !== undefined) {
      const gap = after.t - before.t;
      if (gap > longest) longest = gap;
    }
  }
  return Math.round(longest);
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
    longestGap: longestFrameGap(session.frames),
    idleFrames: session.idleFrames ?? 0,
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

function hasFrame(script: Script): boolean {
  return script.bursts.some((burst) => burst.some((step) => step.kind === "frame"));
}

/** Plays the script in a real browser twice, slow and overlapping: clean when no followed element
 * jumps, no page error happens, and the overlapping clicks settle where the slow ones did. */
export async function checkPage(
  root: string,
  path: string,
  script: Script,
  viewport?: Viewport,
  options?: { readonly sheet?: string },
): Promise<CheckReport> {
  if (options?.sheet !== undefined && !hasFrame(script))
    throw new TypeError("gerak: --sheet needs a frame step in the script");
  return withBrowser(root, async (browser, served) => {
    const size = viewport ?? DEFAULT_VIEWPORT;
    const { report, shots } = await runCheck(
      browser,
      new URL(path, served.url).href,
      script,
      viewport,
    );
    if (options?.sheet !== undefined && shots.length > 0) {
      const sheetPng = await contactSheet(
        browser,
        shots.map((shot) => ({
          label: shot.label,
          png: shot.png,
          width: size.width,
          height: size.height,
        })),
      );
      await mkdir(dirname(options.sheet), { recursive: true });
      await writeFile(options.sheet, sheetPng);
      return { ...report, sheet: options.sheet };
    }
    return report;
  });
}

function hasProbeOrFrame(script: Script): boolean {
  return script.bursts.some((burst) =>
    burst.some((step) => step.kind === "probe" || step.kind === "frame"),
  );
}

function rounded(value: number, step: number): number {
  const result = Math.round(value / step) * step;
  const fixed = Number(result.toFixed(2));
  return Object.is(fixed, -0) ? 0 : fixed;
}

/** One check at one viewport: the slow and the overlapping real sessions, side by side, and a
 * virtual session for the probes and frames when the script has any. */
async function runCheck(
  browser: Browser,
  url: string,
  script: Script,
  viewport?: Viewport,
): Promise<{ readonly report: CheckReport; readonly shots: readonly Shot[] }> {
  const [reference, fast, virtual] = await Promise.all([
    realSession(browser, url, script, true, viewport),
    realSession(browser, url, script, false, viewport),
    hasProbeOrFrame(script) ? virtualSession(browser, url, script, 60, viewport) : undefined,
  ]);
  const slow = summary(reference, script);
  const overlapping = summary(fast, script, reference);
  if (virtual === undefined)
    return {
      report: { clean: cleanOf(slow) && cleanOf(overlapping), slow, overlapping },
      shots: [],
    };
  const probeErrors = virtual.errors;
  const report: { -readonly [K in keyof CheckReport]: CheckReport[K] } = {
    clean: cleanOf(slow) && cleanOf(overlapping) && probeErrors.length === 0,
    slow,
    overlapping,
  };
  if (virtual.probes !== undefined && virtual.probes.length > 0) {
    const probes: Record<string, Record<string, ProbeEntry>> = {};
    for (const probe of virtual.probes) {
      const entries: Record<string, ProbeEntry> = {};
      for (const [name, entry] of Object.entries(probe.seen)) {
        entries[name] = {
          x: rounded(entry.x, 0.1),
          y: rounded(entry.y, 0.1),
          width: rounded(entry.width, 0.1),
          height: rounded(entry.height, 0.1),
          opacity: rounded(entry.opacity, 0.01),
          hidden: entry.hidden,
        };
      }
      probes[probe.label] = entries;
    }
    report.probes = probes;
  }
  if (probeErrors.length > 0) report.probeErrors = probeErrors;
  return { report, shots: virtual.shots ?? [] };
}

/** Plays `checkPage` at each viewport size, clean when every size is clean. */
export async function checkPageSizes(
  root: string,
  path: string,
  script: Script,
  sizes: readonly Viewport[],
  options?: { readonly sheet?: string },
): Promise<SizedReport<CheckReport>> {
  if (options?.sheet !== undefined && !hasFrame(script))
    throw new TypeError("gerak: --sheet needs a frame step in the script");
  return withBrowser(root, async (browser, served) => {
    const url = new URL(path, served.url).href;
    const results: Record<string, CheckReport> = {};
    const tiles: {
      readonly label: string;
      readonly png: Buffer;
      readonly width: number;
      readonly height: number;
    }[] = [];
    let clean = true;
    for (const viewport of sizes) {
      const { report, shots } = await runCheck(browser, url, script, viewport);
      const key = `${viewport.width}x${viewport.height}`;
      results[key] = report;
      if (!report.clean) clean = false;
      if (options?.sheet !== undefined) {
        for (const shot of shots)
          tiles.push({
            label: `${key} · ${shot.label}`,
            png: shot.png,
            width: viewport.width,
            height: viewport.height,
          });
      }
    }
    if (options?.sheet !== undefined && tiles.length > 0) {
      const sheetPng = await contactSheet(browser, tiles);
      await mkdir(dirname(options.sheet), { recursive: true });
      await writeFile(options.sheet, sheetPng);
      return { clean, sizes: results, sheet: options.sheet };
    }
    return { clean, sizes: results };
  });
}

export interface ReplayReport {
  readonly same: boolean;
  readonly frames: number;
  readonly differences: readonly string[];
}

async function runReplay(
  browser: Browser,
  url: string,
  script: Script,
  viewport?: Viewport,
): Promise<ReplayReport> {
  const [first, again, half] = await Promise.all([
    virtualSession(browser, url, script, 60, viewport),
    virtualSession(browser, url, script, 60, viewport),
    virtualSession(browser, url, script, 30, viewport),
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
  if (followed === 0) {
    const targets: string[] = [];
    if (script.track !== undefined) targets.push(script.track);
    const names = followOf(script);
    if (names.length > 0) targets.push(`follow: ${names.join(", ")}`);
    found.push(`no frame showed an element matching ${targets.join(" or ")}`);
  }
  return {
    same: found.length === 0,
    frames: first.frames.length,
    differences: found.slice(0, 20),
  };
}

/** Plays the script on virtual time twice at 60 fps and once at 30 fps: the same clicks at the same
 * times must place every followed element the same at every shared frame. */
export function replayPage(
  root: string,
  path: string,
  script: Script,
  viewport?: Viewport,
): Promise<ReplayReport> {
  return withBrowser(root, (browser, served) =>
    runReplay(browser, new URL(path, served.url).href, script, viewport),
  );
}

/** Plays `replayPage` at each viewport size, clean when every size is same. */
export function replayPageSizes(
  root: string,
  path: string,
  script: Script,
  sizes: readonly Viewport[],
): Promise<SizedReport<ReplayReport>> {
  return withBrowser(root, async (browser, served) => {
    const url = new URL(path, served.url).href;
    const results: Record<string, ReplayReport> = {};
    let clean = true;
    for (const viewport of sizes) {
      const report = await runReplay(browser, url, script, viewport);
      results[`${viewport.width}x${viewport.height}`] = report;
      if (!report.same) clean = false;
    }
    return { clean, sizes: results };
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
    readonly readyTimeoutMs?: number;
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
        const sheetPng = await contactSheet(
          browser,
          picked.map((tile) => ({
            label: `frame-${String(tile.index).padStart(5, "0")} · ${tile.ms} ms`,
            png: tile.png,
            width: options.width,
            height: options.height,
          })),
          true,
        );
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
