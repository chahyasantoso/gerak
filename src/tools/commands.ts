import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  contactSheet,
  DEFAULT_VIEWPORT,
  DEFAULTS,
  differences,
  frameCount,
  jumps,
  launch,
  realSession,
  render,
  virtualSession,
  waitsInSlow,
  type Jump,
  type LaunchMode,
  followOf,
  type ProbeEntry,
  type Script,
  type Session,
  type Shot,
  type Step,
  type TimelineRead,
  type Viewport,
  type Visitor,
} from "./page.ts";
import type { BootDiagnostics, FirstInputDiagnostics } from "./boot.ts";
import { coverageOf } from "./coverage.ts";
import { drawnDiffersIn } from "./drawn.ts";
import { findingOf, isRecord, rounded, type Finding, type Pass } from "./finding.ts";
import { spanCosts, type SpanCost } from "./frames.ts";
import { heldOverTextIn } from "./held.ts";
import { jumpsIn } from "./jumps.ts";
import { buildMotionJumpSteps, formatNumber, groupsInPoses } from "./motion-findings.ts";
import { travellingIn } from "./still.ts";
import { serve, type Served } from "./serve.ts";
import { StallError } from "./stall.ts";
import type { Pose } from "../core/types.ts";
import type { Browser } from "playwright-core";

async function writeSheet(
  browser: Browser,
  path: string,
  tiles: Parameters<typeof contactSheet>[1],
  deterministic = false,
): Promise<void> {
  const sheetPng = await contactSheet(browser, tiles, deterministic);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, sheetPng);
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

/** A scroll step's share of the range: `scroll` itself, or `scroll / of` in the page's own unit. */
function scrollShare(scroll: unknown, of: unknown): number {
  if (of === undefined) {
    if (typeof scroll !== "number" || !Number.isFinite(scroll) || scroll < 0 || scroll > 1)
      throw new TypeError("gerak: a scroll step's share must be a number between 0 and 1");
    return scroll;
  }
  if (
    typeof of !== "number" ||
    !Number.isFinite(of) ||
    of <= 0 ||
    typeof scroll !== "number" ||
    !Number.isFinite(scroll) ||
    scroll < 0 ||
    scroll > of
  )
    throw new TypeError(
      `gerak: a scroll step with "of" needs "of" above 0 and "scroll" from 0 to "of" (scroll ${String(scroll)}, of ${String(of)})`,
    );
  return scroll / of;
}

/** A drag step's `by`: px to the right and px down. */
function distance(by: unknown): readonly [number, number] {
  const [dx, dy, ...rest]: readonly unknown[] = Array.isArray(by) ? by : [];
  if (
    typeof dx !== "number" ||
    typeof dy !== "number" ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    rest.length > 0
  )
    throw new TypeError("gerak: a drag step's by is [dx, dy] in px");
  return [dx, dy];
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
  const kinds = (["click", "hover", "scroll", "drag", "key", "probe", "frame"] as const).filter(
    (k) => step[k] !== undefined,
  );
  const [kind] = kinds;
  if (kind === undefined || kinds.length !== 1)
    throw new TypeError(
      "gerak: a step object must name exactly one of click, hover, scroll, drag, key, probe, or frame",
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
      const to = scrollShare(step.scroll, step.of);
      const ms = nonNegative(step.ms, "ms", 1000);
      const axis = step.axis;
      if (axis !== undefined && axis !== "x" && axis !== "y")
        throw new TypeError('gerak: a scroll step\'s axis must be "x" or "y"');
      return axis === undefined ? { kind, to, after, ms } : { kind, to, after, ms, axis };
    }
    case "drag": {
      const selector = step.drag;
      if (typeof selector !== "string")
        throw new TypeError("gerak: a drag step's selector must be a string");
      const pointer = step.pointer ?? "mouse";
      if (pointer !== "mouse" && pointer !== "touch")
        throw new TypeError('gerak: a drag step\'s pointer must be "mouse" or "touch"');
      return {
        kind,
        selector,
        by: distance(step.by),
        ms: nonNegative(step.ms, "ms", 300),
        hold: nonNegative(step.hold, "hold", 0),
        rest: nonNegative(step.rest, "rest", 0),
        pointer,
        after,
      };
    }
    case "key": {
      const key = step.key;
      if (typeof key !== "string" || key.length === 0)
        throw new TypeError('gerak: a key step names a key, as "ArrowRight" or "Enter"');
      return { kind, key, after };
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
  const named = (parsedFollow?.length ?? 0) + (parsedThree?.length ?? 0);
  if (!hasDom && named === 0)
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
  if (parsedFollow !== undefined) script.follow = parsedFollow;
  const settle = optionalNumber(value.settle, "settle");
  const jump = optionalNumber(value.jump, "jump");
  const near = optionalNumber(value.near, "near");
  if (settle !== undefined) script.settle = settle;
  if (jump !== undefined) script.jump = jump;
  if (near !== undefined) script.near = near;
  const stall = optionalNumber(value.stall, "stall");
  if (stall !== undefined) {
    if (stall <= 0) throw new TypeError("gerak: the script's stall must be a number above 0");
    script.stall = stall;
  }
  const holdMs = optionalNumber(value.holdMs, "holdMs");
  const holdScroll = optionalNumber(value.holdScroll, "holdScroll");
  if (holdMs !== undefined) script.holdMs = holdMs;
  if (holdScroll !== undefined) script.holdScroll = holdScroll;
  if (value.spans !== undefined) {
    const spans = value.spans;
    if (
      !Array.isArray(spans) ||
      spans.some((entry: unknown) => typeof entry !== "string" || entry.length === 0)
    )
      throw new TypeError("gerak: the script's `spans` is a list of non-empty selectors");
    script.spans = spans.filter((entry): entry is string => typeof entry === "string");
  }
  return script;
}

export type {
  BootDiagnostics,
  BootLcp,
  BootLongTasks,
  BootNonComposited,
  BootResource,
  BootTransfer,
  FirstInputDiagnostics,
} from "./boot.ts";
export type { Finding, Pass } from "./finding.ts";

export interface PassDiagnostics {
  readonly frames: number;
  readonly idleFrames?: number;
  /** Frame time per span of the scroll; the real-time session only. */
  readonly spans?: readonly SpanCost[];
  /** Startup metrics read before the first burst; the real-time session only. */
  readonly boot?: BootDiagnostics;
  /** What the script's first input set off, until the page was quiet; the real-time session only. */
  readonly firstInput?: FirstInputDiagnostics;
}

export interface CheckReport {
  readonly clean: boolean;
  /** The most `track` elements and `follow` nodes any frame matched, and how many followed keys moved. */
  readonly followed: { readonly elements: number; readonly nodes: number; readonly moved: number };
  readonly passes: readonly Pass[];
  readonly renderer: string;
  /** Staying jumps of the virtual passes, worst first, at most 20. */
  readonly jumps: readonly Finding[];
  readonly settledOff: readonly string[];
  readonly findings: readonly Finding[];
  /** Leaving jumps, and what the real-time session finds; never decides `clean`. */
  readonly info: readonly Finding[];
  /** Page, probe and frame errors, each prefixed by its pass. */
  readonly errors: readonly string[];
  /** Page errors of the real-time session, when it played; never decides `clean`. */
  readonly realErrors?: readonly string[];
  readonly probes?: Readonly<Record<string, Readonly<Record<string, ProbeEntry>>>>;
  readonly sheet?: string;
  readonly diagnostics?: Partial<Record<Pass, PassDiagnostics>>;
}

export interface CheckOptions {
  readonly sheet?: string;
  /** Adds a real-time session with the overlapping timing; its findings go to `info`. */
  readonly real?: boolean;
  /** Adds frame counts and `idleFrames` per pass, and with `real` boot and first-input metrics and frame time per span. */
  readonly diagnostics?: boolean;
  /** Opens the page as a visitor who asked for reduced motion, and finds what still moves by itself. */
  readonly reduced?: boolean;
}

export interface SizedReport<R> {
  readonly clean: boolean;
  readonly sizes: Readonly<Record<string, R>>;
  readonly sheet?: string;
}

const LISTED_JUMPS = 20;

function jumpFinding(jump: Jump, pass: Pass): Finding {
  return findingOf(
    "jump",
    pass,
    jump.name,
    jump.centred,
    jump.at,
    jump.scrollY,
    `moved ${jump.px} px in one frame${jump.leaving ? " while leaving" : ""}`,
  );
}

function settledOffOf(session: Session, reference: Session, near: number): string[] {
  return session.settled.flatMap((seen, burst) =>
    differences(seen, reference.settled[burst] ?? {}, near).map((d) => `burst ${burst}: ${d}`),
  );
}

/** Whether the slow pass would differ from the overlapping one: some step waits in it. */
function needsSlow(script: Script): boolean {
  return script.bursts.some((burst) => burst.some(waitsInSlow));
}

function diagnosticsOf(session: Session): PassDiagnostics {
  const base = { frames: session.frames.length };
  return session.idleFrames === undefined ? base : { ...base, idleFrames: session.idleFrames };
}

/** Serves `root`, opens Chromium in `mode`, and hands both to `use`; closes them however `use` ends. */
async function withBrowser<T>(
  root: string,
  use: (browser: Browser, served: Served) => Promise<T>,
  mode: LaunchMode,
): Promise<T> {
  const served = await serve(root);
  let browser: Browser | undefined;
  try {
    browser = await launch(mode);
    return await use(browser, served);
  } finally {
    await browser?.close();
    await served.close();
  }
}

function hasFrame(script: Script): boolean {
  return script.bursts.some((burst) => burst.some((step) => step.kind === "frame"));
}

/** Plays the script on virtual time, overlapping and, when a step waits, slow: clean when no followed
 * element jumps, no page error happens, and the overlapping steps settle where the slow ones did. */
export async function checkPage(
  root: string,
  path: string,
  script: Script,
  viewport?: Viewport,
  options?: CheckOptions,
): Promise<CheckReport> {
  if (options?.sheet !== undefined && !hasFrame(script))
    throw new TypeError("gerak: --sheet needs a frame step in the script");
  return withBrowser(
    root,
    async (browser, served) => {
      const size = viewport ?? DEFAULT_VIEWPORT;
      const { report, shots } = await runCheck(
        browser,
        new URL(path, served.url).href,
        script,
        viewport,
        options,
      );
      if (options?.sheet !== undefined && shots.length > 0) {
        await writeSheet(
          browser,
          options.sheet,
          shots.map((shot) => ({
            label: shot.label,
            png: shot.png,
            width: size.width,
            height: size.height,
          })),
        );
        return { ...report, sheet: options.sheet };
      }
      return report;
    },
    "gpu",
  );
}

function probesOf(session: Session): Record<string, Record<string, ProbeEntry>> | undefined {
  if (session.probes === undefined || session.probes.length === 0) return undefined;
  const probes: Record<string, Record<string, ProbeEntry>> = {};
  for (const probe of session.probes) {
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
  return probes;
}

/** The most `track` elements and `follow` nodes any frame of the session matched. */
function followedIn(session: Session): { elements: number; nodes: number } {
  let elements = 0;
  let nodes = 0;
  for (const frame of session.frames) {
    let frameElements = 0;
    let frameNodes = 0;
    for (const entry of Object.values(frame.drawn ?? {}))
      switch (entry.from) {
        case "track":
          frameElements += 1;
          break;
        case "follow":
          frameNodes += 1;
          break;
      }
    elements = Math.max(elements, frameElements);
    nodes = Math.max(nodes, frameNodes);
  }
  return { elements, nodes };
}

/** One check at one viewport: a page that stops answering is a report that is not clean. */
async function runCheck(
  browser: Browser,
  url: string,
  script: Script,
  viewport?: Viewport,
  options?: CheckOptions,
): Promise<{ readonly report: CheckReport; readonly shots: readonly Shot[] }> {
  try {
    return await playCheck(browser, url, script, viewport, options);
  } catch (error) {
    if (!(error instanceof StallError)) throw error;
    const report: CheckReport = {
      clean: false,
      followed: { elements: 0, nodes: 0, moved: 0 },
      passes: [],
      renderer: "none",
      jumps: [],
      settledOff: [],
      findings: [],
      info: [],
      errors: [error.message],
    };
    return { report, shots: [] };
  }
}

function visitorAt(viewport: Viewport | undefined): Visitor {
  return viewport === undefined ? {} : { viewport };
}

/** The virtual passes decide `clean`; `real` adds an info-only session. */
async function playCheck(
  browser: Browser,
  url: string,
  script: Script,
  viewport?: Viewport,
  options?: CheckOptions,
): Promise<{ readonly report: CheckReport; readonly shots: readonly Shot[] }> {
  const reduced = options?.reduced === true;
  const visitor: Visitor = { ...visitorAt(viewport), reduced };
  const [overlapping, slow] = await Promise.all([
    virtualSession(browser, url, script, 60, visitor),
    needsSlow(script) ? virtualSession(browser, url, script, 60, visitor, true) : undefined,
  ]);
  // The real session plays alone, after the virtual passes, so its frame times are its own.
  let real: Session | undefined;
  let realStopped: string | undefined;
  if (options?.real === true)
    try {
      real = await realSession(browser, url, script, visitor, {
        boot: options?.diagnostics === true,
      });
    } catch (error) {
      realStopped = `the real session stopped: ${error instanceof Error ? error.message : String(error)}`;
    }
  const limit = script.jump ?? DEFAULTS.jump;
  const played: { readonly pass: Pass; readonly session: Session }[] = [
    { pass: "overlapping", session: overlapping },
  ];
  if (slow !== undefined) played.unshift({ pass: "slow", session: slow });
  const staying: { readonly jump: Jump; readonly pass: Pass }[] = [];
  const info: Finding[] = [];
  const errors: string[] = [];
  const findings: Finding[] = [];
  for (const { pass, session } of played) {
    const drawn = drawnDiffersIn(session.frames, pass);
    findings.push(...drawn.findings);
    info.push(...drawn.info);
    const held = heldOverTextIn(session.frames, pass, script);
    findings.push(...held.findings);
    info.push(...held.info);
    if (reduced) findings.push(...travellingIn(session.frames, pass));
    for (const jump of jumps(session.frames, limit))
      if (jump.leaving) info.push(jumpFinding(jump, pass));
      else staying.push({ jump, pass });
    for (const error of session.errors) errors.push(`${pass}: ${error}`);
  }
  if (real !== undefined)
    for (const jump of jumps(real.frames, limit)) info.push(jumpFinding(jump, "real"));
  const listed = staying
    .sort((a, b) => b.jump.px - a.jump.px)
    .slice(0, LISTED_JUMPS)
    .map(({ jump, pass }) => jumpFinding(jump, pass));
  const settledOff =
    slow === undefined ? [] : settledOffOf(overlapping, slow, script.near ?? DEFAULTS.near);
  const coverage = coverageOf(
    script,
    played.map((entry) => entry.session),
  );
  errors.push(...coverage.errors);
  const followed = { ...followedIn(overlapping), moved: coverage.moved };
  if (slow !== undefined) {
    const more = followedIn(slow);
    followed.elements = Math.max(followed.elements, more.elements);
    followed.nodes = Math.max(followed.nodes, more.nodes);
  }
  const clean =
    errors.length === 0 && listed.length === 0 && settledOff.length === 0 && findings.length === 0;
  const report: { -readonly [K in keyof CheckReport]: CheckReport[K] } = {
    clean,
    followed,
    passes: [
      ...played.map((entry) => entry.pass),
      ...(real === undefined ? [] : ["real" as const]),
    ],
    renderer: overlapping.renderer ?? "none",
    jumps: listed,
    settledOff,
    findings,
    info,
    errors,
  };
  if (real !== undefined) report.realErrors = real.errors;
  else if (realStopped !== undefined) report.realErrors = [realStopped];
  const probes = probesOf(overlapping);
  if (probes !== undefined) report.probes = probes;
  if (options?.diagnostics === true) {
    const diagnostics: Partial<Record<Pass, PassDiagnostics>> = {};
    for (const { pass, session } of played) diagnostics[pass] = diagnosticsOf(session);
    if (real !== undefined)
      diagnostics.real = {
        ...diagnosticsOf(real),
        spans: spanCosts(real.frames, real.spanBoxes),
        ...(real.boot === undefined ? {} : { boot: real.boot }),
        ...(real.firstInput === undefined ? {} : { firstInput: real.firstInput }),
      };
    report.diagnostics = diagnostics;
  }
  return { report, shots: overlapping.shots ?? [] };
}

/** Plays `checkPage` at each viewport size, clean when every size is clean. */
export async function checkPageSizes(
  root: string,
  path: string,
  script: Script,
  sizes: readonly Viewport[],
  options?: CheckOptions,
): Promise<SizedReport<CheckReport>> {
  if (options?.sheet !== undefined && !hasFrame(script))
    throw new TypeError("gerak: --sheet needs a frame step in the script");
  return withBrowser(
    root,
    async (browser, served) => {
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
        const { report, shots } = await runCheck(browser, url, script, viewport, options);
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
        await writeSheet(browser, options.sheet, tiles);
        return { clean, sizes: results, sheet: options.sheet };
      }
      return { clean, sizes: results };
    },
    "gpu",
  );
}

export interface ReplayReport {
  readonly same: boolean;
  readonly frames: number;
  readonly differences: readonly string[];
}

/** Px apart two frame rates may place a followed node: `near` when a step is live input, else 0.5. */
export function frameRateTolerance(script: Script): number {
  const live = script.bursts.some((burst) => burst.some((step) => isLiveInput(step)));
  return live ? (script.near ?? DEFAULTS.near) : 0.5;
}

/** Whether a step's events reach the page with the frames it draws, so their timing differs by frame rate. */
function isLiveInput(step: Step): boolean {
  switch (step.kind) {
    case "scroll":
    case "hover":
    case "drag":
      return true;
    case "key":
    case "click":
    case "probe":
    case "frame":
      return false;
  }
}

async function runReplay(
  browser: Browser,
  url: string,
  script: Script,
  viewport?: Viewport,
): Promise<ReplayReport> {
  try {
    return await playReplay(browser, url, script, viewport);
  } catch (error) {
    if (!(error instanceof StallError)) throw error;
    return { same: false, frames: 0, differences: [error.message] };
  }
}

async function playReplay(
  browser: Browser,
  url: string,
  script: Script,
  viewport?: Viewport,
): Promise<ReplayReport> {
  const visitor = visitorAt(viewport);
  const [first, again, half] = await Promise.all([
    virtualSession(browser, url, script, 60, visitor),
    virtualSession(browser, url, script, 60, visitor),
    virtualSession(browser, url, script, 30, visitor),
  ]);
  const tolerance = frameRateTolerance(script);
  const found: string[] = [];
  first.frames.forEach((frame, i) => {
    const other = again.frames[i];
    if (other === undefined) found.push(`frame ${i} is missing on the second run`);
    else
      for (const d of differences(other.seen, frame.seen, 0))
        found.push(`frame ${i} at ${Math.round(frame.t)} ms, second run: ${d}`);
    const shared = i % 2 === 0 ? half.frames[i / 2] : undefined;
    if (shared !== undefined)
      for (const d of differences(shared.seen, frame.seen, tolerance))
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
  return withBrowser(
    root,
    (browser, served) => runReplay(browser, new URL(path, served.url).href, script, viewport),
    "software",
  );
}

/** Plays `replayPage` at each viewport size, clean when every size is same. */
export function replayPageSizes(
  root: string,
  path: string,
  script: Script,
  sizes: readonly Viewport[],
): Promise<SizedReport<ReplayReport>> {
  return withBrowser(
    root,
    async (browser, served) => {
      const url = new URL(path, served.url).href;
      const results: Record<string, ReplayReport> = {};
      let clean = true;
      for (const viewport of sizes) {
        const report = await runReplay(browser, url, script, viewport);
        results[`${viewport.width}x${viewport.height}`] = report;
        if (!report.same) clean = false;
      }
      return { clean, sizes: results };
    },
    "software",
  );
}

export interface RenderReport {
  readonly clean: boolean;
  readonly frames: number;
  readonly pageErrors: readonly string[];
  readonly verified: boolean;
  readonly same: boolean;
  readonly looped?: boolean;
  readonly seam?: "poses" | "bytes";
  readonly differences: readonly string[];
  readonly sheet?: string;
}

function seamFindings(
  posesByFrame: ReadonlyMap<number, readonly TimelineRead[]>,
  lastBelowMs: number,
): string[] {
  if (lastBelowMs < 5) return ["loop check requires at least 6 frames below ms"];
  const indices = [lastBelowMs - 2, lastBelowMs - 1, lastBelowMs, 0, 1, 2];
  const frameReads = indices.map((i) => posesByFrame.get(i) ?? []);
  const firstFrame = frameReads[0] ?? [];
  const loopingIndices: number[] = [];
  for (let i = 0; i < firstFrame.length; i += 1) {
    if (firstFrame[i]?.loop === true) loopingIndices.push(i);
  }
  const findings: string[] = [];
  const emptySteps = new Set<string>();
  const prefix = loopingIndices.length > 1;
  loopingIndices.forEach((timelineIndex, loopOrder) => {
    const snapshots = frameReads.map((list) => list[timelineIndex]?.poses);
    const cutAtStart = new Set(frameReads[3]?.[timelineIndex]?.cuts ?? []);
    const base = snapshots[0];
    if (base === undefined) return;
    for (const key of Object.keys(base)) {
      if (cutAtStart.has(key)) continue;
      const sixPoses: Pose[] = [];
      let presentInAll = true;
      for (const snap of snapshots) {
        const pose = snap?.[key];
        if (pose === undefined) {
          presentInAll = false;
          break;
        }
        sixPoses.push(pose);
      }
      if (!presentInAll) continue;
      for (const group of groupsInPoses(sixPoses, emptySteps)) {
        const steps = buildMotionJumpSteps(sixPoses, group, { stepKeys: emptySteps });
        if (jumpsIn(steps).includes(2)) {
          const seamStep = steps[2];
          if (seamStep === undefined) continue;
          const size = formatNumber(seamStep.size);
          const label = prefix ? `t${loopOrder}:${key}` : key;
          findings.push(
            `${label} ${group} jumps at the loop seam, ${size} (frame ${lastBelowMs} to frame 0)`,
          );
        }
      }
    }
  });
  return findings;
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
    /** ms a call into the page may take before it counts as stopped; default 10000. */
    readonly stall?: number;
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
      const lastBelowMs = Math.ceil((options.ms * options.fps) / 1000) - 1;
      const posesAt = checkLoop
        ? lastBelowMs >= 5
          ? new Set([0, 1, 2, lastBelowMs - 2, lastBelowMs - 1, lastBelowMs])
          : new Set([0])
        : undefined;
      let firstHash: string | undefined;
      let lastHash: string | undefined;
      const first = await render(
        browser,
        url,
        posesAt === undefined ? options : { ...options, posesAt },
        async (index, png) => {
          const needsHash = verified || (checkLoop && (index === 0 || index === count - 1));
          const hash = needsHash ? createHash("sha256").update(png).digest("hex") : undefined;
          if (verified && hash !== undefined) hashes.push(hash);
          if (index === 0 && hash !== undefined) firstHash = hash;
          if (index === count - 1 && hash !== undefined) lastHash = hash;
          if (pickedSet.has(index))
            picked.push({ index, ms: Math.round((index * 1000) / options.fps), png });
          await writeFile(join(options.out, `frame-${String(index).padStart(5, "0")}.png`), png);
        },
      );
      if (options.sheet !== undefined && picked.length > 0) {
        await writeSheet(
          browser,
          options.sheet,
          picked.map((tile) => ({
            label: `frame-${String(tile.index).padStart(5, "0")} · ${tile.ms} ms`,
            png: tile.png,
            width: options.width,
            height: options.height,
          })),
          true,
        );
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
      let looped = false;
      let seam: "poses" | "bytes" | undefined;
      if (checkLoop) {
        const hasLoopingTimeline = [...first.poses.values()].some((reads) =>
          reads.some((entry) => entry.loop),
        );
        if (hasLoopingTimeline) {
          seam = "poses";
          loopDifferences.push(...seamFindings(first.poses, lastBelowMs));
          looped = loopDifferences.length === 0;
        } else {
          seam = "bytes";
          looped = count >= 2 && firstHash !== undefined && firstHash === lastHash;
          if (!looped) {
            loopDifferences.push(
              count < 2
                ? "loop check requires at least 2 frames"
                : `frame 0 and final frame ${count - 1} differed`,
            );
          }
        }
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
      if (checkLoop) {
        report.looped = looped;
        if (seam !== undefined) report.seam = seam;
      }
      if (options.sheet !== undefined) report.sheet = options.sheet;
      return report;
    },
    "deterministic",
  );
}

export async function readScript(file: string): Promise<Script> {
  return parseScript(await readFile(file, "utf8"));
}
