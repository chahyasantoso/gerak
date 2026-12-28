import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  BOOT_OBSERVER,
  toBootDiagnostics,
  toFirstInput,
  type BootDiagnostics,
  type FirstInputDiagnostics,
} from "./boot.ts";
import { isRecord, type Centred } from "./finding.ts";
import type { SpanBox } from "./frames.ts";
import { jumpsIn, type JumpStep } from "./jumps.ts";
import type { Browser, CDPSession, Page, Request } from "playwright-core";
import { pointerOf, type PointerKind } from "./pointer.ts";
import { DEFAULT_STALL, guardTab, type Guard, type Position } from "./stall.ts";
import { HIDDEN_OPACITY, READERS, TIMELINES, VIRTUAL_TIME_FLAG } from "../core/reader.ts";
import type { Pose } from "../core/types.ts";

export type Step =
  | { readonly kind: "click"; readonly selector: string; readonly after: number }
  | { readonly kind: "hover"; readonly selector: string; readonly after: number }
  | {
      readonly kind: "scroll";
      readonly to: number;
      readonly after: number;
      readonly ms: number;
      readonly axis?: "x" | "y";
    }
  | {
      /** Presses the centre of `selector`, rests `hold` ms, goes `by` px over `ms`, rests `rest` ms and lets go. */
      readonly kind: "drag";
      readonly selector: string;
      readonly by: readonly [number, number];
      readonly ms: number;
      readonly hold: number;
      readonly rest: number;
      readonly pointer: PointerKind;
      readonly after: number;
    }
  | { readonly kind: "key"; readonly key: string; readonly after: number }
  | { readonly kind: "probe"; readonly label: string; readonly after: number }
  | { readonly kind: "frame"; readonly label: string; readonly after: number };

/** A script: which elements to follow, and bursts of steps, each followed by a settle. */
export interface Script {
  /** Selector of the elements to follow, such as `[data-cookie]`. */
  readonly track?: string;
  /** Attribute naming each followed element; elements with the same value are the same one. */
  readonly name?: string;
  /** Attribute an element carries while it leaves; its jumps are reported apart. */
  readonly leaving?: string;
  /** Names of written nodes to follow through their writers' readers: DOM `id`, `Object3D.name`, particle `name`. */
  readonly follow?: readonly string[];
  /** Alias of `follow`. */
  readonly three?: readonly string[];
  /** Each burst is a list of click, hover, scroll, drag or key steps, with probes and frames between them. */
  readonly bursts: readonly (readonly Step[])[];
  /** ms to wait after each burst; default 2500. */
  readonly settle?: number;
  /** A move above this many px between two frames is a jump; default 40. */
  readonly jump?: number;
  /** Settled places further apart than this many px differ; default 8. */
  readonly near?: number;
  /** A followed node covering text longer than this many ms is held over it; default 300. */
  readonly holdMs?: number;
  /** Or covering it while the page scrolls this share of its scroll range; default 0.05. */
  readonly holdScroll?: number;
  /** Selectors whose elements are the spans of the real frame-cost diagnostics, instead of tenths. */
  readonly spans?: readonly string[];
  /** ms a call into the page may take before the page counts as stopped and its tab is closed; default 10000. */
  readonly stall?: number;
}

/** Every script default, in one place. */
export const DEFAULTS = {
  settle: 2500,
  jump: 40,
  near: 8,
  holdMs: 300,
  holdScroll: 0.05,
  stall: DEFAULT_STALL,
} as const;

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly leaving: boolean;
}

/** How one followed element or node is drawn at one read: centre, box size, opacity and state. */
export interface Drawn extends Place {
  readonly width: number;
  readonly height: number;
  readonly opacity: number;
  readonly hidden: boolean;
  /** Whether a `track` selector or a `follow` name matched it. */
  readonly from: "track" | "follow";
  /** Why its drawn state is not its written pose, when its reader says so. */
  readonly differs?: string;
  /** How many cuts its writer has recorded for this node. */
  readonly cuts?: number;
}

/** Where each followed element's centre is, by its name. */
export type Seen = Record<string, Place>;

/** A text element a followed node covers: `id` is the element's for the session, `name` its tag and words. */
export interface CoveredText {
  readonly id: number;
  readonly name: string;
}

export interface Frame {
  readonly t: number;
  /** The shown followed centres; jumps read these only. */
  readonly seen: Seen;
  readonly scrollY?: number;
  readonly scrollX?: number;
  /** Every followed element and node, shown or not; virtual sessions read it. */
  readonly drawn?: Readonly<Record<string, Drawn>>;
  /** Per followed key, the text elements it covers; virtual sessions read it. */
  readonly covers?: Readonly<Record<string, readonly CoveredText[]>>;
  /** scrollHeight − clientHeight of the page at this read. */
  readonly scrollRange?: number;
  /** scrollY plus half the viewport height; real sessions read it. */
  readonly middle?: number;
  /** Whether the script scrolled or dragged in this frame; virtual sessions say it. */
  readonly driven?: boolean;
}

/** The page size every session opens at unless given one. */
export const DEFAULT_VIEWPORT: Viewport = { width: 1280, height: 800 };

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export interface ProbeEntry {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly opacity: number;
  readonly hidden: boolean;
}

export interface Probe {
  readonly label: string;
  readonly at: number;
  readonly seen: Readonly<Record<string, ProbeEntry>>;
}

export interface Shot {
  readonly label: string;
  readonly at: number;
  readonly png: Buffer;
}

export interface Session {
  readonly frames: readonly Frame[];
  readonly settled: readonly Seen[];
  readonly errors: readonly string[];
  readonly idleFrames?: number;
  readonly probes?: readonly Probe[];
  readonly shots?: readonly Shot[];
  /** The WebGL unmasked renderer, or "none" without WebGL; virtual sessions read it. */
  readonly renderer?: string;
  /** The page box of each `spans` selector's first match, read at the end; real sessions read it. */
  readonly spanBoxes?: readonly SpanBox[];
  /** Startup metrics read right after load completion when requested on a real session. */
  readonly boot?: BootDiagnostics;
  /** What the first input set off, when requested on a real session whose script has an input. */
  readonly firstInput?: FirstInputDiagnostics;
}

const WEBGL_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
] as const;

const DETERMINISTIC_ARGS = ["--deterministic-mode", "--enable-begin-frame-control"] as const;

const GPU_ARGS = ["--use-gl=angle", "--use-angle=default", "--enable-unsafe-swiftshader"] as const;

/** software draws WebGL on SwiftShader; deterministic adds frame control; gpu draws on the GPU and
 * falls back to SwiftShader where none is present. */
export type LaunchMode = "software" | "gpu" | "deterministic";

/** The Chromium arguments a launch in `mode` passes. */
export function launchArgs(mode: LaunchMode): readonly string[] {
  switch (mode) {
    case "software":
      return [...WEBGL_ARGS];
    case "deterministic":
      return [...WEBGL_ARGS, ...DETERMINISTIC_ARGS];
    case "gpu":
      return [...GPU_ARGS];
  }
}

/** Playwright's browser cache path from `PLAYWRIGHT_BROWSERS_PATH` or the OS default. */
function playwrightCacheDir(): string {
  const configured = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (configured !== undefined && configured !== "") return configured;
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA;
    return localAppData !== undefined && localAppData !== ""
      ? join(localAppData, "ms-playwright")
      : join(homedir(), "AppData", "Local", "ms-playwright");
  }
  if (process.platform === "darwin") return join(homedir(), "Library", "Caches", "ms-playwright");
  return join(homedir(), ".cache", "ms-playwright");
}

/** Directory names in `cacheDir`, or empty when the cache directory is missing. */
function installedBrowsers(cacheDir: string): readonly string[] {
  try {
    return readdirSync(cacheDir);
  } catch {
    return [];
  }
}

/** Builds the error message when `playwright-core` cannot be imported. */
export function missingPlaywrightMessage(dirs: readonly string[], cacheDir: string): string {
  const chromium = dirs.filter((dir) => dir.startsWith("chromium")).sort();
  if (chromium.length > 0) {
    return (
      `gerak: the tools need playwright-core. Found Chromium in ${cacheDir}: ${chromium.join(", ")}. ` +
      "Install the playwright-core version whose browser revision matches it, or run " +
      "`npm i -D playwright-core` and `npx playwright-core install chromium-headless-shell`."
    );
  }
  return (
    `gerak: the tools need playwright-core (no Chromium build found in ${cacheDir}). ` +
    "Install it with `npm i -D playwright-core` and then run " +
    "`npx playwright-core install chromium-headless-shell`."
  );
}

export async function launch(mode: LaunchMode = "software"): Promise<Browser> {
  let loaded: typeof import("playwright-core");
  try {
    loaded = await import("playwright-core");
  } catch {
    const cacheDir = playwrightCacheDir();
    throw new Error(missingPlaywrightMessage(installedBrowsers(cacheDir), cacheDir));
  }
  return loaded.chromium.launch({ args: [...launchArgs(mode)] });
}

/** Replaces the page's clock: `performance.now()` reads a time the tool sets, and an animation
 * frame runs only when the tool draws one. */
export const VIRTUAL_TIME = `(() => {
  let now = 0;
  let begins = 0;
  let queue = [];
  let id = 0;
  const cancelled = new Set();
  const realRaf = window.requestAnimationFrame.bind(window);
  window.__gerakRealRaf = realRaf;
  for (const type of ["pointerdown", "pointermove"])
    window.addEventListener(type, (event) => {
      window.__gerakPointer = [event.clientX, event.clientY];
    }, { capture: true, passive: true });
  performance.now = () => now;
  window[${JSON.stringify(VIRTUAL_TIME_FLAG)}] = true;
  window.requestAnimationFrame = (callback) => { id += 1; queue.push({ id, callback }); return id; };
  window.cancelAnimationFrame = (handle) => { cancelled.add(handle); };
  window.__gerakLoadingFrame = () => {
    begins += 1000 / 60;
    window.__gerakTime(0, true);
  };
  window.__gerakTime = (to, draw) => {
    now = begins + to;
    if (!draw) return;
    const ready = queue;
    queue = [];
    for (const entry of ready) {
      if (cancelled.delete(entry.id)) continue;
      try { entry.callback(now); } catch (error) { setTimeout(() => { throw error; }); }
    }
  };
})();`;

/** Gives the page `__gerakRead(track, name, leaving, follow)`, the shown followed centres, `__gerakReadFull`,
 * every followed reader entry, `__gerakReadCheck`, that read with the text each node covers and the scroll
 * range, and `__gerakFollow(...)`, which reads once per frame after its callbacks. */
export const READ = `(() => {
  const readers = () => {
    const list = globalThis[${JSON.stringify(READERS)}];
    return Array.isArray(list) ? list : [];
  };
  const domState = (element, box) => {
    let shown = box.width > 0 && box.height > 0;
    let opacity = 1;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const own = Number(style.opacity);
      if (Number.isFinite(own)) opacity *= own;
      if (style.display === "none" || style.visibility === "hidden") shown = false;
    }
    if (opacity < ${HIDDEN_OPACITY}) shown = false;
    return { shown, opacity };
  };
  const surfaceOf = (surface) =>
    surface instanceof Element
      ? surface.tagName.toLowerCase() + (surface.id ? "#" + surface.id : "")
      : String(surface);
  const full = (entry, leaving, from) => {
    const out = {
      x: entry.x, y: entry.y, width: entry.width, height: entry.height,
      opacity: entry.opacity, hidden: Boolean(entry.hidden), leaving, from,
    };
    if (entry.pose && typeof entry.pose === "object") out.pose = { ...entry.pose };
    if (entry.surface !== undefined) out.surface = surfaceOf(entry.surface);
    if (typeof entry.differs === "string") out.differs = entry.differs;
    if (typeof entry.cuts === "number") out.cuts = entry.cuts;
    return out;
  };
  const ofElement = (element, leaving) => {
    for (const reader of readers()) {
      if (!reader || typeof reader.node !== "function") continue;
      const entry = reader.node(element);
      if (entry && typeof entry === "object") return full(entry, leaving, "track");
    }
    const box = element.getBoundingClientRect();
    const { shown, opacity } = domState(element, box);
    return {
      x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height,
      opacity, hidden: !shown, leaving, from: "track",
    };
  };
  const surfaceElement = (element) => {
    for (const reader of readers()) {
      if (!reader || typeof reader.node !== "function") continue;
      const entry = reader.node(element);
      if (entry && typeof entry === "object")
        return entry.surface instanceof Element ? entry.surface : undefined;
    }
    return element;
  };
  const readFull = (track, name, leaving, follow, surfaces) => {
    const seen = {};
    if (typeof track === "string" && typeof name === "string") {
      for (const element of document.querySelectorAll(track)) {
        const key = element.getAttribute(name);
        if (key === null) continue;
        seen[key] = ofElement(element, Boolean(leaving) && element.hasAttribute(leaving));
        const surface = surfaces ? surfaceElement(element) : undefined;
        if (surface) surfaces.push({ key, surface });
      }
    }
    if (Array.isArray(follow) && follow.length > 0) {
      for (const reader of readers()) {
        if (!reader || typeof reader.read !== "function") continue;
        const entries = reader.read(follow);
        if (typeof entries !== "object" || entries === null) continue;
        for (const [key, entry] of Object.entries(entries)) {
          if (!entry || typeof entry !== "object") continue;
          seen[key] = full(entry, false, "follow");
          if (surfaces && entry.surface instanceof Element)
            surfaces.push({ key, surface: entry.surface });
        }
      }
    }
    return seen;
  };
  const allowed = (element) => element.closest("[data-gerak-allow-overlap]") !== null;
  const textIds = new WeakMap();
  let nextTextId = 0;
  const textId = (element) => {
    let id = textIds.get(element);
    if (id === undefined) {
      id = nextTextId;
      nextTextId += 1;
      textIds.set(element, id);
    }
    return id;
  };
  const textName = (element, text) => {
    const words = text.replace(/\\s+/g, " ").trim();
    const short = words.length > 24 ? words.slice(0, 24) + "\\u2026" : words;
    return element.tagName.toLowerCase() + (element.id ? "#" + element.id : "") + ' "' + short + '"';
  };
  // Screen-reader-only text: it or an ancestor clips its overflow inside a box at most 1 px wide or high.
  const visuallyHidden = (element, seen) => {
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      const known = seen.get(node);
      if (known !== undefined) return known;
      const style = getComputedStyle(node);
      const clips = style.overflowX !== "visible" || style.overflowY !== "visible" ||
        style.clip !== "auto" || style.clipPath !== "none";
      const box = node.getBoundingClientRect();
      if (clips && (box.width <= 1 || box.height <= 1)) {
        seen.set(node, true);
        return true;
      }
    }
    return false;
  };
  const texts = (inside) => {
    const hidden = new Map();
    const own = new Map();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || node.data.trim() === "") continue;
      if (parent.closest("script, style, noscript, template, canvas")) continue;
      if (inside.some((surface) => surface.contains(parent))) continue;
      const list = own.get(parent);
      if (list) list.push(node);
      else own.set(parent, [node]);
    }
    const out = [];
    for (const [element, nodes] of own) {
      if (!domState(element, { width: 1, height: 1 }).shown) continue;
      if (visuallyHidden(element, hidden)) continue;
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      let words = "";
      for (const node of nodes) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        words += node.data;
        if (r.width <= 0 || r.height <= 0) continue;
        left = Math.min(left, r.left); top = Math.min(top, r.top);
        right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
      }
      if (right <= left || bottom <= top) continue;
      out.push({
        element, left, top, right, bottom, id: textId(element), name: textName(element, words),
      });
    }
    return out;
  };
  const hittable = (element) => {
    const prior = element.style.getPropertyValue("pointer-events");
    const priority = element.style.getPropertyPriority("pointer-events");
    element.style.setProperty("pointer-events", "auto", "important");
    return () => {
      if (prior === "") element.style.removeProperty("pointer-events");
      else element.style.setProperty("pointer-events", prior, priority);
    };
  };
  // Both elements take hits for the call, so pointer-events: none on either leaves the order true.
  const above = (surface, element, x, y) => {
    const restoreSurface = hittable(surface);
    let list;
    try {
      const restoreText = hittable(element);
      try {
        list = document.elementsFromPoint(x, y);
      } finally {
        restoreText();
      }
    } finally {
      restoreSurface();
    }
    const node = list.indexOf(surface);
    const text = list.findIndex((at) => at === element || at.contains(element));
    return node !== -1 && (text === -1 || node < text);
  };
  const covering = (seen, surfaces) => {
    const covers = {};
    const shown = surfaces.filter(({ key }) => seen[key] && !seen[key].hidden);
    if (shown.length === 0) return covers;
    const list = texts(surfaces.map(({ surface }) => surface));
    for (const { key, surface } of shown) {
      if (allowed(surface)) continue;
      const e = seen[key];
      const left = e.x - e.width / 2, top = e.y - e.height / 2;
      const right = left + e.width, bottom = top + e.height;
      for (const text of list) {
        if (allowed(text.element) || text.element.contains(surface)) continue;
        const w = Math.min(right, text.right) - Math.max(left, text.left);
        const h = Math.min(bottom, text.bottom) - Math.max(top, text.top);
        if (w <= 0 || h <= 0) continue;
        const smaller = Math.min(e.width * e.height, (text.right - text.left) * (text.bottom - text.top));
        if (w * h < smaller / 2) continue;
        const x = Math.max(left, text.left) + w / 2, y = Math.max(top, text.top) + h / 2;
        if (!above(surface, text.element, x, y)) continue;
        (covers[key] ??= []).push({ id: text.id, name: text.name });
      }
    }
    return covers;
  };
  const readCheck = (track, name, leaving, follow) => {
    const surfaces = [];
    const seen = readFull(track, name, leaving, follow, surfaces);
    const root = document.scrollingElement;
    const range = root
      ? Math.max(0, root.scrollHeight - root.clientHeight) +
        Math.max(0, root.scrollWidth - root.clientWidth)
      : 0;
    return { seen, covers: covering(seen, surfaces), range };
  };
  const read = (track, name, leaving, follow) => {
    const seen = {};
    for (const [key, entry] of Object.entries(readFull(track, name, leaving, follow)))
      if (!entry.hidden) seen[key] = { x: entry.x, y: entry.y, leaving: entry.leaving };
    return seen;
  };
  const probe = (track, name, follow) => {
    const seen = {};
    for (const [key, entry] of Object.entries(readFull(track, name, undefined, follow)))
      seen[key] = {
        x: entry.x, y: entry.y, width: entry.width, height: entry.height,
        opacity: entry.opacity, hidden: entry.hidden,
      };
    return seen;
  };
  window.__gerakReadFull = readFull;
  window.__gerakReadCheck = readCheck;
  window.__gerakRead = read;
  window.__gerakProbe = probe;
  window.__gerakFrames = [];
  const nativeRaf = window.requestAnimationFrame.bind(window);
  let ownRaf = false;
  window.__gerakRafTimes = [];
  window.requestAnimationFrame = (callback) => {
    if (!ownRaf) window.__gerakRafTimes.push(performance.now());
    return nativeRaf(callback);
  };
  const askOwn = (callback) => {
    ownRaf = true;
    try {
      return window.requestAnimationFrame(callback);
    } finally {
      ownRaf = false;
    }
  };
  window.__gerakOwnRaf = askOwn;
  window.__gerakFollow = (track, name, leaving, follow) => {
    const tick = () => {
      setTimeout(
        () =>
          window.__gerakFrames.push({
            t: performance.now(),
            seen: read(track, name, leaving, follow),
            scrollY: window.scrollY,
            scrollX: window.scrollX,
            middle: window.scrollY + window.innerHeight / 2,
            range: document.scrollingElement
              ? Math.max(0, document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight) +
                Math.max(0, document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth)
              : 0,
          }),
        0,
      );
      askOwn(tick);
    };
    askOwn(tick);
  };
})();`;

/** The names a script follows through readers: `follow` and its alias `three`, once each; the one
 * place the alias is merged. */
export function followOf(script: Script): readonly string[] {
  return [...new Set([...(script.follow ?? []), ...(script.three ?? [])])];
}

function toSeen(value: unknown): Seen {
  const seen: Seen = {};
  if (!isRecord(value)) return seen;
  for (const [name, place] of Object.entries(value)) {
    if (!isRecord(place)) continue;
    const { x, y, leaving } = place;
    if (typeof x === "number" && typeof y === "number")
      seen[name] = { x, y, leaving: leaving === true };
  }
  return seen;
}

function toDrawn(value: unknown): Record<string, Drawn> {
  const drawn: Record<string, Drawn> = {};
  if (!isRecord(value)) return drawn;
  for (const [name, entry] of Object.entries(value)) {
    if (!isRecord(entry)) continue;
    const { x, y, width, height, opacity, hidden, leaving, from, differs, cuts } = entry;
    if (
      typeof x !== "number" ||
      typeof y !== "number" ||
      typeof width !== "number" ||
      typeof height !== "number" ||
      typeof opacity !== "number" ||
      typeof hidden !== "boolean" ||
      (from !== "follow" && from !== "track")
    )
      continue;
    const place: Drawn = {
      x,
      y,
      width,
      height,
      opacity,
      hidden,
      leaving: leaving === true,
      from,
      ...(typeof differs === "string" ? { differs } : {}),
      ...(typeof cuts === "number" ? { cuts } : {}),
    };
    drawn[name] = place;
  }
  return drawn;
}

/** The shown centres of a full read, as `__gerakRead` gives them. */
function shownOf(drawn: Readonly<Record<string, Drawn>>): Seen {
  const seen: Seen = {};
  for (const [name, entry] of Object.entries(drawn))
    if (!entry.hidden) seen[name] = { x: entry.x, y: entry.y, leaving: entry.leaving };
  return seen;
}

/** Frames read with `__gerakReadCheck`: each carries its full read, the text covered and the shown centres of it. */
function toDrawnFrames(value: unknown): Frame[] {
  if (!Array.isArray(value)) return [];
  const frames: Frame[] = [];
  for (const entry of value)
    if (isRecord(entry) && typeof entry.t === "number") {
      const scrollY = typeof entry.scrollY === "number" ? entry.scrollY : 0;
      const scrollX = typeof entry.scrollX === "number" ? entry.scrollX : 0;
      const read = isRecord(entry.seen) ? entry.seen : {};
      const drawn = toDrawn(read.seen);
      const scrollRange = typeof read.range === "number" ? read.range : 0;
      const covers = toCovers(read.covers);
      frames.push({
        t: entry.t,
        seen: shownOf(drawn),
        scrollY,
        scrollX,
        drawn,
        covers,
        scrollRange,
      });
    }
  return frames;
}

function toCovers(value: unknown): Record<string, readonly CoveredText[]> {
  const covers: Record<string, readonly CoveredText[]> = {};
  if (!isRecord(value)) return covers;
  for (const [key, texts] of Object.entries(value)) {
    if (!Array.isArray(texts)) continue;
    const list: CoveredText[] = [];
    for (const text of texts)
      if (isRecord(text) && typeof text.id === "number" && typeof text.name === "string")
        list.push({ id: text.id, name: text.name });
    covers[key] = list;
  }
  return covers;
}

function toProbeSeen(value: unknown): Record<string, ProbeEntry> {
  const seen: Record<string, ProbeEntry> = {};
  if (!isRecord(value)) return seen;
  for (const [name, entry] of Object.entries(value)) {
    if (!isRecord(entry)) continue;
    const { x, y, width, height, opacity, hidden } = entry;
    if (
      typeof x === "number" &&
      typeof y === "number" &&
      typeof width === "number" &&
      typeof height === "number" &&
      typeof opacity === "number" &&
      typeof hidden === "boolean"
    )
      seen[name] = { x, y, width, height, opacity, hidden };
  }
  return seen;
}

function toFrames(value: unknown): Frame[] {
  if (!Array.isArray(value)) return [];
  const frames: Frame[] = [];
  for (const entry of value)
    if (isRecord(entry) && typeof entry.t === "number") {
      const scrollY = typeof entry.scrollY === "number" ? entry.scrollY : 0;
      const scrollX = typeof entry.scrollX === "number" ? entry.scrollX : 0;
      const frame: Frame = { t: entry.t, seen: toSeen(entry.seen), scrollY, scrollX };
      const { middle, range } = entry;
      frames.push(
        typeof middle === "number" && typeof range === "number"
          ? { ...frame, middle, scrollRange: range }
          : frame,
      );
    }
  return frames;
}

/** Calls a function the init scripts put on the page's window, with JSON arguments. */
function callPage(page: Page, name: string, args: readonly unknown[]): Promise<unknown> {
  return page.evaluate(
    ({ name, args }) => {
      const found: unknown = Reflect.get(window, name);
      return typeof found === "function" ? Reflect.apply(found, window, args) : undefined;
    },
    { name, args },
  );
}

async function readSeen(page: Page, script: Script): Promise<Seen> {
  return toSeen(
    await callPage(page, "__gerakRead", [
      script.track,
      script.name,
      script.leaving,
      followOf(script),
    ]),
  );
}

export interface Jump {
  readonly name: string;
  readonly px: number;
  readonly at: number;
  readonly leaving: boolean;
  /** The scroll and the drawn box, by its centre, at the frame the jump lands on; 0 by 0 when unread. */
  readonly scrollY: number;
  readonly centred: Centred;
}

interface FrameStep extends JumpStep {
  readonly at: number;
  readonly leaving: boolean;
  readonly scrollY: number;
  readonly centred: Centred;
}

/** Total scroll distance in px between two frames across vertical and horizontal axes. */
export function scrollTravel(before: Frame, after: Frame): number {
  return (
    Math.abs((after.scrollY ?? 0) - (before.scrollY ?? 0)) +
    Math.abs((after.scrollX ?? 0) - (before.scrollX ?? 0))
  );
}

/** The jumps of followed elements by `jumpsIn`, each step allowed `limit` px per 1/60 s plus the scroll
 * between its frames. */
export function jumps(frames: readonly Frame[], limit: number): Jump[] {
  const runs: { readonly name: string; readonly steps: FrameStep[] }[] = [];
  const open = new Map<string, FrameStep[]>();
  for (let i = 1; i < frames.length; i += 1) {
    const before = frames[i - 1];
    const after = frames[i];
    if (before === undefined || after === undefined) continue;
    const frameLength = Math.max(1, (after.t - before.t) / (1000 / 60));
    const scrolled = scrollTravel(before, after);
    const allowed = limit * frameLength + scrolled;
    const stepped = new Set<string>();
    for (const [name, now] of Object.entries(after.seen)) {
      const was = before.seen[name];
      if (was === undefined) continue;
      const cutsBefore = before.drawn?.[name]?.cuts ?? 0;
      const cutsAfter = after.drawn?.[name]?.cuts ?? 0;
      if (cutsAfter !== cutsBefore) {
        open.delete(name);
        continue;
      }
      const px = Math.hypot(now.x - was.x, now.y - was.y);
      let steps = open.get(name);
      if (steps === undefined) {
        steps = [];
        open.set(name, steps);
        runs.push({ name, steps });
      }
      const drawn = after.drawn?.[name];
      const width = drawn?.width ?? 0;
      const height = drawn?.height ?? 0;
      steps.push({
        size: px,
        frameLength,
        allowed,
        at: after.t,
        leaving: now.leaving,
        scrollY: after.scrollY ?? 0,
        centred: { x: now.x, y: now.y, width, height },
      });
      stepped.add(name);
    }
    for (const name of [...open.keys()]) if (!stepped.has(name)) open.delete(name);
  }
  const found: Jump[] = [];
  for (const { name, steps } of runs)
    for (const k of jumpsIn(steps)) {
      const step = steps[k];
      if (step !== undefined)
        found.push({
          name,
          px: Math.round(step.size),
          at: Math.round(step.at),
          leaving: step.leaving,
          scrollY: Math.round(step.scrollY),
          centred: step.centred,
        });
    }
  return found.sort((a, b) => a.at - b.at);
}

/** What differs between two readings: missing, extra, or further apart than `near` px. */
export function differences(got: Seen, want: Seen, near: number): string[] {
  const found: string[] = [];
  for (const [name, place] of Object.entries(want)) {
    const there = got[name];
    if (there === undefined) found.push(`${name} is missing`);
    else {
      const off = Math.hypot(there.x - place.x, there.y - place.y);
      if (off > near) found.push(`${name} is ${Math.round(off)} px off`);
    }
  }
  for (const name of Object.keys(got)) if (want[name] === undefined) found.push(`${name} is extra`);
  return found;
}

/** Who opens the page: how big their screen is, and whether they asked for reduced motion. */
export interface Visitor {
  readonly viewport?: Viewport;
  readonly reduced?: boolean;
}

async function open(
  browser: Browser,
  url: string,
  virtual: boolean,
  { viewport = DEFAULT_VIEWPORT, reduced = false }: Visitor,
  script: Script,
  pass: string,
  boot = false,
): Promise<[Page, string[], Guard]> {
  const visitor = {
    viewport,
    hasTouch: hasFinger(script),
    reducedMotion: reduced ? ("reduce" as const) : ("no-preference" as const),
  };
  const { page, guard } = await guardTab(
    browser,
    () => browser.newPage(visitor),
    pass,
    script.stall,
  );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  try {
    if (virtual) await page.addInitScript(VIRTUAL_TIME);
    if (boot) await page.addInitScript(BOOT_OBSERVER);
    await page.addInitScript(READ);
    await loaded(page, guard, url, errors);
  } catch (error) {
    await guard.close();
    throw error;
  }
  return [page, errors, guard];
}

/** A navigation of a page that keeps answering may take this long, as under playwright's own limit. */
const NAVIGATION_MS = 30_000;

/** ms a page gets to be ready by itself, before its loading screen is drawn. */
const LOADS_WITHIN = 500;

/** Formats a timeout duration in whole seconds when exact, otherwise in milliseconds. */
export function formatTimeout(ms: number): string {
  return ms >= 1000 && ms % 1000 === 0 ? `${ms / 1000} s` : `${ms} ms`;
}

/** Opens the page and waits until network, fonts, and window.__gerakReady promises settle. A page that is slower gets
 * frames meanwhile, for a loading screen that must play to its end; the tool's time 0 comes after them. */
async function loaded(
  page: Page,
  guard: Guard,
  url: string,
  errors: string[],
  readyTimeoutMs = 15_000,
): Promise<void> {
  await guard.navigate(
    () => page.goto(url, { waitUntil: "networkidle", timeout: 0 }),
    NAVIGATION_MS,
  );
  await guard.call(() => page.evaluate(() => document.fonts.ready.then(() => undefined)));
  const result = await guard.call(
    () =>
      page.evaluate(
        async ({ timeoutMs, loadsWithin }) => {
          const failures: string[] = [];
          const began = Date.now();
          const deadline = began + timeoutMs;
          const drawLoading: unknown = Reflect.get(window, "__gerakLoadingFrame");
          const loading = setInterval(() => {
            if (typeof drawLoading === "function" && Date.now() - began > loadsWithin)
              Reflect.apply(drawLoading, window, []);
          }, 1000 / 60);
          try {
            let index = 0;
            for (;;) {
              const raw: unknown = Reflect.get(window, "__gerakReady");
              if (!Array.isArray(raw) || index >= raw.length) break;
              const batch = raw.slice(index);
              index = raw.length;
              const remaining = deadline - Date.now();
              if (remaining <= 0) return { timedOut: true, failures };
              let timer: ReturnType<typeof setTimeout> | undefined;
              const outcome = await Promise.race([
                Promise.allSettled(batch.map((item) => Promise.resolve(item))).then((settled) => ({
                  timedOut: false as const,
                  settled,
                })),
                new Promise<{ timedOut: true }>((resolve) => {
                  timer = setTimeout(() => resolve({ timedOut: true }), remaining);
                }),
              ]);
              if (timer !== undefined) clearTimeout(timer);
              if (outcome.timedOut) return { timedOut: true, failures };
              for (const entry of outcome.settled) {
                if (entry.status === "rejected") failures.push(String(entry.reason));
              }
            }
            return { timedOut: false, failures };
          } finally {
            clearInterval(loading);
          }
        },
        { timeoutMs: readyTimeoutMs, loadsWithin: LOADS_WITHIN },
      ),
    guard.stall + readyTimeoutMs,
  );
  if (result.timedOut) {
    throw new Error(
      `gerak: the page's ready() promises did not settle in ${formatTimeout(readyTimeoutMs)}, though its requestAnimationFrame callbacks ran meanwhile`,
    );
  }
  for (const failure of result.failures) if (!errors.includes(failure)) errors.push(failure);
}

/** The centre of an element in the current viewport; throws if missing or outside the viewport. */
async function targetCentre(
  page: Page,
  guard: Guard,
  selector: string,
): Promise<readonly [number, number]> {
  // A page that spins ends the probe as a stall; a target that never appears waits `stall` ms, then playwright's timeout.
  await guard.call(() => page.evaluate(() => 1));
  const box = await page.locator(selector).first().boundingBox({ timeout: guard.stall });
  if (box === null) throw new Error(`gerak: nothing to target at ${selector}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const view = page.viewportSize();
  if (view !== null && (x < 0 || y < 0 || x > view.width || y > view.height))
    throw new Error(`gerak: ${selector} is outside the ${view.width}x${view.height} page`);
  return [x, y];
}

async function scrollReal(
  page: Page,
  to: number,
  ms: number,
  axis: "x" | "y" = "y",
): Promise<void> {
  await page.evaluate(
    ({ to, ms, axis }) =>
      new Promise<void>((resolve) => {
        const el = document.scrollingElement;
        if (el === null) {
          resolve();
          return;
        }
        const horizontal = axis === "x";
        const range = horizontal
          ? Math.max(0, el.scrollWidth - el.clientWidth)
          : Math.max(0, el.scrollHeight - el.clientHeight);
        const start = horizontal ? el.scrollLeft : el.scrollTop;
        const end = range * to;
        const go = (pos: number): void => {
          el.scrollTo(
            horizontal ? { left: pos, behavior: "instant" } : { top: pos, behavior: "instant" },
          );
        };
        if (ms <= 0 || start === end) {
          go(end);
          resolve();
          return;
        }
        const ownRaf: unknown = Reflect.get(window, "__gerakOwnRaf");
        const ask = (cb: FrameRequestCallback) => {
          if (typeof ownRaf === "function") Reflect.apply(ownRaf, window, [cb]);
          else requestAnimationFrame(cb);
        };
        // Each frame moves the same distance, so a slow frame delays the scroll instead of making it leap.
        const frames = Math.max(1, Math.round(ms / (1000 / 60)));
        let drawn = 0;
        const tick = () => {
          drawn += 1;
          const u = Math.min(1, drawn / frames);
          go(start + (end - start) * u);
          if (u >= 1) resolve();
          else ask(tick);
        };
        ask(tick);
      }),
    { to, ms, axis },
  );
}

/** Frames of the browser's own to wait for a pointer's move; one it scrolls with is never told to the page. */
const TOLD_WITHIN = 4;

/** Waits until the page heard that the pointer is at `x` and `y`: the browser holds a move back to a frame of its own. */
async function pointerTold(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    ({ x, y, frames }) =>
      new Promise<void>((resolve) => {
        const realRaf: unknown = Reflect.get(window, "__gerakRealRaf");
        const wait = (left: number): void => {
          const at: unknown = Reflect.get(window, "__gerakPointer");
          const told = Array.isArray(at) && Math.hypot(at[0] - x, at[1] - y) < 1.5;
          if (told || left === 0 || typeof realRaf !== "function") resolve();
          else Reflect.apply(realRaf, window, [() => wait(left - 1)]);
        };
        wait(frames);
      }),
    { x, y, frames: TOLD_WITHIN },
  );
}

async function setScrollAndWait(page: Page, target: number, axis: "x" | "y" = "y"): Promise<void> {
  await page.evaluate(
    ({ target, axis }) =>
      new Promise<void>((resolve) => {
        const el = document.scrollingElement;
        if (el === null) {
          resolve();
          return;
        }
        const horizontal = axis === "x";
        const before = horizontal ? el.scrollLeft : el.scrollTop;
        el.scrollTo(
          horizontal ? { left: target, behavior: "instant" } : { top: target, behavior: "instant" },
        );
        if ((horizontal ? el.scrollLeft : el.scrollTop) === before) {
          resolve();
          return;
        }
        const realRaf: unknown = Reflect.get(window, "__gerakRealRaf");
        if (typeof realRaf === "function") {
          Reflect.apply(realRaf, window, [() => resolve()]);
        } else {
          requestAnimationFrame(() => resolve());
        }
      }),
    { target, axis },
  );
}

function hasFinger(script: Script): boolean {
  return script.bursts.some((burst) =>
    burst.some((step) => step.kind === "drag" && step.pointer === "touch"),
  );
}

/** Whether a step waits the settle time in a slow pass: one that acts on the page, with `after` above 0. */
export function waitsInSlow(step: Step): boolean {
  switch (step.kind) {
    case "click":
    case "hover":
    case "scroll":
    case "drag":
    case "key":
      return step.after > 0;
    case "probe":
    case "frame":
      return false;
  }
}

/** Whether a step is something a visitor does, not something the tool reads. */
function isInput(step: Step): boolean {
  switch (step.kind) {
    case "click":
    case "hover":
    case "scroll":
    case "drag":
    case "key":
      return true;
    case "probe":
    case "frame":
      return false;
  }
}

/** ms with no long task and no load before a page counts as quiet after its first input. */
const QUIET_MS = 500;

/** The longest wait, past the settle of the first burst with an input, for the page to be quiet. */
const QUIET_WITHIN_MS = 10_000;

/** Whether a call into the page failed because the page went to another address meanwhile. */
function wasNavigation(error: unknown): boolean {
  return error instanceof Error && error.message.includes("because of a navigation");
}

/** Measures what the first input sets off: `start` before the input, `read` once its burst has settled. */
function firstInputMeter(page: Page, guard: Guard) {
  const loading = new Set<Request>();
  let started = false;
  let lastLoad = 0;
  const ended = (request: Request): void => {
    if (loading.delete(request)) lastLoad = Date.now();
  };
  const watch = (request: Request): void => {
    loading.add(request);
  };
  return {
    start: async (): Promise<void> => {
      if (started) return;
      started = true;
      page.on("request", watch);
      page.on("requestfinished", ended);
      page.on("requestfailed", ended);
      await guard.call(() => callPage(page, "__gerakStartFirstInput", []));
    },
    read: async (): Promise<FirstInputDiagnostics | undefined> => {
      if (!started) return undefined;
      const deadline = Date.now() + QUIET_WITHIN_MS;
      for (;;) {
        let raw: unknown;
        try {
          raw = await guard.call(() => callPage(page, "__gerakReadFirstInput", []));
        } catch (error) {
          // Asks again until the new page answers, so the session's next call does not land between the two.
          if (wasNavigation(error) && Date.now() < deadline) continue;
          throw error;
        }
        const found = toFirstInput(raw);
        if (found === undefined) return undefined;
        const quiet =
          loading.size === 0 && Date.now() - lastLoad >= QUIET_MS && found.idleMs >= QUIET_MS;
        if (quiet || Date.now() >= deadline) return { quiet, ...found.cost };
        await page.waitForTimeout(100);
      }
    },
  };
}

function slowWait(step: Step, settle: number): number {
  return waitsInSlow(step) ? settle : step.after;
}

/** Plays the script in real time, reading the followed elements on every animation frame. */
export async function realSession(
  browser: Browser,
  url: string,
  script: Script,
  visitor: Visitor = {},
  options: { readonly boot?: boolean } = {},
): Promise<Session> {
  const [page, errors, guard] = await open(
    browser,
    url,
    false,
    visitor,
    script,
    "real",
    options.boot === true,
  );
  const frames: Frame[] = [];
  const settled: Seen[] = [];
  let playing = 0;
  let boot: BootDiagnostics | undefined;
  let firstInput: FirstInputDiagnostics | undefined;
  const meter = options.boot === true ? firstInputMeter(page, guard) : undefined;
  /** Takes the frames the page has kept since the last time, so a tab that crashes loses only those after it. */
  const take = async (): Promise<void> => {
    const kept: unknown = await guard.call(() =>
      page.evaluate((from) => {
        const all: unknown = Reflect.get(window, "__gerakFrames");
        return Array.isArray(all) ? all.slice(from) : [];
      }, frames.length),
    );
    frames.push(...toFrames(kept));
  };
  try {
    if (options.boot === true) {
      boot = toBootDiagnostics(await guard.call(() => callPage(page, "__gerakReadBoot", [])));
    }
    const began = Date.now();
    await guard.call(() =>
      callPage(page, "__gerakFollow", [
        script.track,
        script.name,
        script.leaving,
        followOf(script),
      ]),
    );
    await page.waitForTimeout(1000);
    const settle = script.settle ?? DEFAULTS.settle;
    let settleStart = 0;
    let idleFrames: number | undefined;
    const readIdle = (): Promise<number> =>
      guard.call(() =>
        page.evaluate((from) => {
          const end = performance.now();
          const start = Math.max(from, end - 1000);
          const raw: unknown = Reflect.get(window, "__gerakRafTimes");
          if (!Array.isArray(raw)) return 0;
          return raw.filter((t): t is number => typeof t === "number" && t >= start && t <= end)
            .length;
        }, settleStart),
      );
    for (const [burst, steps] of script.bursts.entries()) {
      playing = burst;
      for (const [index, step] of steps.entries()) {
        await page.waitForTimeout(step.after);
        guard.mark({ burst, step: index, kind: step.kind, time: Date.now() - began });
        if (isInput(step)) await meter?.start();
        switch (step.kind) {
          case "click": {
            const [x, y] = await targetCentre(page, guard, step.selector);
            await guard.call(() => page.mouse.click(x, y));
            break;
          }
          case "hover": {
            const [x, y] = await targetCentre(page, guard, step.selector);
            await guard.call(() => page.mouse.move(x, y));
            break;
          }
          case "scroll": {
            await guard.call(
              () => scrollReal(page, step.to, step.ms, step.axis ?? "y"),
              guard.stall + step.ms,
            );
            break;
          }
          case "drag": {
            const [x, y] = await targetCentre(page, guard, step.selector);
            const pointer = await pointerOf(page, step.pointer);
            await guard.call(() => pointer.down(x, y));
            await page.waitForTimeout(step.hold);
            const moves = Math.max(1, Math.round((step.ms * 60) / 1000));
            for (let i = 1; i <= moves; i += 1) {
              await page.waitForTimeout(step.ms / moves);
              const u = i / moves;
              await guard.call(() => pointer.move(x + step.by[0] * u, y + step.by[1] * u));
            }
            await page.waitForTimeout(step.rest);
            await guard.call(() => pointer.up());
            break;
          }
          case "key":
            await guard.call(() => page.keyboard.press(step.key));
            break;
          case "probe":
          case "frame":
            break;
        }
      }
      guard.mark({ burst, time: Date.now() - began });
      settleStart = await guard.call(() => page.evaluate(() => performance.now()));
      await page.waitForTimeout(settle);
      settled.push(await guard.call(() => readSeen(page, script)));
      await take();
      // Read before the wait for a quiet page, which would push the settle out of its last second.
      idleFrames = await readIdle();
      firstInput ??= await meter?.read();
    }
    idleFrames ??= await readIdle();
    await take();
    const base = {
      frames,
      settled,
      errors,
      idleFrames,
      ...(boot === undefined ? {} : { boot }),
      ...(firstInput === undefined ? {} : { firstInput }),
    };
    const spans = script.spans;
    if (spans === undefined) return base;
    const boxes = await guard.call(() =>
      page.evaluate((selectors) => {
        return selectors.map((selector) => {
          const element = document.querySelector(selector);
          if (element === null) return null;
          const rect = element.getBoundingClientRect();
          return { top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY };
        });
      }, spans),
    );
    const spanBoxes = spans.map((span, i): SpanBox => {
      const box = boxes[i];
      return box === null || box === undefined ? { span } : { span, box };
    });
    return { ...base, spanBoxes };
  } catch (error) {
    if (frames.length === 0) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    errors.push(
      `the session stopped in burst ${playing} (${reason}); its ${frames.length} frames before that are kept`,
    );
    return {
      frames,
      settled,
      errors,
      ...(boot === undefined ? {} : { boot }),
      ...(firstInput === undefined ? {} : { firstInput }),
    };
  } finally {
    await guard.close();
  }
}

/** Plays the script on virtual time: a frame every `1000 / fps` ms, each step at its own time,
 * and the followed elements read after every frame; `slow` spaces the steps as `waitsInSlow` says. */
export async function virtualSession(
  browser: Browser,
  url: string,
  script: Script,
  fps: number,
  visitor: Visitor = {},
  slow = false,
): Promise<Session> {
  const pass = slow ? "slow" : "overlapping";
  const [page, errors, guard] = await open(browser, url, true, visitor, script, pass);
  try {
    const renderer = await guard.call(() =>
      page.evaluate(() => {
        const gl = document.createElement("canvas").getContext("webgl");
        if (gl === null) return "none";
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        const name: unknown = gl.getParameter(
          info === null ? gl.RENDERER : info.UNMASKED_RENDERER_WEBGL,
        );
        return typeof name === "string" ? name : "none";
      }),
    );
    const frames: Frame[] = [];
    const settled: Seen[] = [];
    const probes: Probe[] = [];
    const shots: Shot[] = [];
    const frameStep = 1000 / fps;
    let drawn = 0;
    let position: Position = {};
    const drawTimes = async (times: readonly number[], driven = false): Promise<Frame[]> => {
      if (times.length === 0) return [];
      const raw: unknown = await guard.call(() =>
        page.evaluate(
          ({ times, track, name, leaving, follow }) => {
            const timeFn: unknown = Reflect.get(window, "__gerakTime");
            const readFn: unknown = Reflect.get(window, "__gerakReadCheck");
            if (typeof timeFn !== "function" || typeof readFn !== "function") return [];
            const batch: { t: number; seen: unknown; scrollY: number; scrollX: number }[] = [];
            for (const t of times) {
              Reflect.apply(timeFn, window, [t, true]);
              batch.push({
                t,
                seen: Reflect.apply(readFn, window, [track, name, leaving, follow]),
                scrollY: window.scrollY,
                scrollX: window.scrollX,
              });
            }
            return batch;
          },
          {
            times,
            track: script.track,
            name: script.name,
            leaving: script.leaving,
            follow: followOf(script),
          },
        ),
      );
      const batch = toDrawnFrames(raw);
      return driven ? batch.map((frame) => ({ ...frame, driven: true })) : batch;
    };
    const drawUntil = async (time: number): Promise<void> => {
      let end = drawn;
      while ((end + 1) * frameStep <= time + 1e-6) end += 1;
      if (end <= drawn) return;
      const start = drawn + 1;
      drawn = end;
      guard.mark({ ...position, time: start * frameStep });
      const times: number[] = [];
      for (let i = start; i <= end; i += 1) times.push(i * frameStep);
      frames.push(...(await drawTimes(times)));
    };
    /** Sets the page's time, never to before the last frame, whose own time may be a rounding later. */
    const setTime = (time: number): Promise<unknown> =>
      guard.call(() => callPage(page, "__gerakTime", [Math.max(time, drawn * frameStep), false]));
    /** Draws each frame up to `ms` after `from`, giving `input` the share of the way that frame shows and its time before it. */
    const drive = async (
      from: number,
      ms: number,
      input: (share: number, time: number) => Promise<void>,
    ): Promise<void> => {
      while (ms > 0 && (drawn + 1) * frameStep <= from + ms + 1e-6) {
        drawn += 1;
        const t = drawn * frameStep;
        guard.mark({ ...position, time: t });
        await guard.call(() => input(Math.min(1, Math.max(0, (t - from) / ms)), t));
        frames.push(...(await drawTimes([t], true)));
      }
    };
    // Frame 0 is drawn and read before any step, so a step at time 0 is seen moving.
    guard.mark({ time: 0 });
    frames.push(...(await drawTimes([0])));
    const settle = script.settle ?? DEFAULTS.settle;
    let at = 0;
    for (const [burst, steps] of script.bursts.entries()) {
      for (const [index, step] of steps.entries()) {
        at += slow ? slowWait(step, settle) : step.after;
        position = { burst, step: index, kind: step.kind };
        await drawUntil(at);
        guard.mark({ ...position, time: at });
        await setTime(at);
        switch (step.kind) {
          case "click": {
            const [x, y] = await targetCentre(page, guard, step.selector);
            await guard.call(() => page.mouse.click(x, y));
            break;
          }
          case "hover": {
            const [x, y] = await targetCentre(page, guard, step.selector);
            await guard.call(() => page.mouse.move(x, y));
            break;
          }
          case "scroll": {
            const axis = step.axis ?? "y";
            const bounds = await guard.call(() =>
              page.evaluate((scrollAxis) => {
                const el = document.scrollingElement;
                if (el === null) return { start: 0, range: 0 };
                return scrollAxis === "x"
                  ? {
                      start: el.scrollLeft,
                      range: Math.max(0, el.scrollWidth - el.clientWidth),
                    }
                  : {
                      start: el.scrollTop,
                      range: Math.max(0, el.scrollHeight - el.clientHeight),
                    };
              }, axis),
            );
            const end = bounds.range * step.to;
            await drive(at, step.ms, (u) =>
              setScrollAndWait(page, bounds.start + (end - bounds.start) * u, axis),
            );
            at += step.ms;
            guard.mark({ ...position, time: at });
            await guard.call(() => setScrollAndWait(page, end, axis));
            await setTime(at);
            break;
          }
          case "drag": {
            const [x, y] = await targetCentre(page, guard, step.selector);
            const [dx, dy] = step.by;
            const pointer = await pointerOf(page, step.pointer);
            await guard.call(() => pointer.down(x, y));
            await drive(at, step.hold, () => Promise.resolve());
            at += step.hold;
            await setTime(at);
            const moveTo = async (toX: number, toY: number): Promise<void> => {
              await pointer.move(toX, toY);
              await pointerTold(page, toX, toY);
            };
            await drive(at, step.ms, async (u, time) => {
              // The page hears of the move at the time it is made, so a throw has the same speed at any frame rate.
              await setTime(time);
              await moveTo(x + dx * u, y + dy * u);
            });
            at += step.ms;
            await setTime(at);
            await guard.call(() => moveTo(x + dx, y + dy));
            await drive(at, step.rest, () => Promise.resolve());
            at += step.rest;
            await setTime(at);
            await guard.call(() => pointer.up());
            break;
          }
          case "key":
            await guard.call(() => page.keyboard.press(step.key));
            break;
          case "probe": {
            const seen = toProbeSeen(
              await guard.call(() =>
                callPage(page, "__gerakProbe", [script.track, script.name, followOf(script)]),
              ),
            );
            probes.push({ label: step.label, at, seen });
            break;
          }
          case "frame": {
            const png = await guard.call(() => page.screenshot({ type: "png" }));
            shots.push({ label: step.label, at, png });
            break;
          }
        }
      }
      position = { burst };
      at += settle;
      await drawUntil(at);
      guard.mark({ ...position, time: at });
      settled.push(await guard.call(() => readSeen(page, script)));
    }
    guard.mark({ time: at });
    await guard.call(() => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0))));
    const session: { -readonly [K in keyof Session]: Session[K] } = {
      frames,
      settled,
      errors,
      renderer,
    };
    if (probes.length > 0) session.probes = probes;
    if (shots.length > 0) session.shots = shots;
    return session;
  } finally {
    await guard.close();
  }
}

/** How many frames virtual time draws over `ms` at `fps`, inclusive of frame 0. */
export function frameCount(ms: number, fps: number): number {
  return Math.floor((ms * fps) / 1000) + 1;
}

async function warmupFrame(cdp: CDPSession, interval: number): Promise<void> {
  await cdp.send("HeadlessExperimental.beginFrame", {
    frameTimeTicks: 500,
    interval,
    noDisplayUpdates: true,
  });
}

/** Advances one deterministic compositor frame and returns its PNG bytes. */
async function captureFrame(
  cdp: CDPSession,
  frameTimeTicks: number,
  interval: number,
  previous?: Buffer,
): Promise<Buffer> {
  const first = await cdp.send("HeadlessExperimental.beginFrame", {
    frameTimeTicks,
    interval,
    screenshot: { format: "png" },
  });
  if (first.screenshotData !== undefined) return Buffer.from(first.screenshotData, "base64");
  if (previous !== undefined) return previous;
  const retry = await cdp.send("HeadlessExperimental.beginFrame", {
    frameTimeTicks: frameTimeTicks + interval / 2,
    interval,
    screenshot: { format: "png" },
  });
  if (retry.screenshotData !== undefined) return Buffer.from(retry.screenshotData, "base64");
  throw new Error("gerak: browser produced no screenshot for frame");
}

/** One registered timeline's state read from the page at a rendered frame. */
export interface TimelineRead {
  readonly loop: boolean;
  readonly ms: number;
  readonly poses: Record<string, Pose>;
  readonly cuts: readonly string[];
}

function toPose(value: unknown): Pose | undefined {
  if (!isRecord(value)) return undefined;
  const pose: Pose = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "number" && Number.isFinite(entry)) pose[key] = entry;
  }
  return pose;
}

function toTimelineReads(value: unknown): TimelineRead[] {
  if (!Array.isArray(value)) return [];
  const out: TimelineRead[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const { loop, ms, poses, cuts } = entry;
    if (typeof loop !== "boolean" || typeof ms !== "number" || !isRecord(poses)) continue;
    const readPoses: Record<string, Pose> = {};
    for (const [key, rawPose] of Object.entries(poses)) {
      const pose = toPose(rawPose);
      if (pose !== undefined) readPoses[key] = pose;
    }
    const readCuts: string[] = [];
    if (Array.isArray(cuts)) {
      for (const item of cuts) if (typeof item === "string") readCuts.push(item);
    }
    out.push({ loop, ms, poses: readPoses, cuts: readCuts });
  }
  return out;
}

async function readTimelines(page: Page): Promise<readonly TimelineRead[]> {
  const raw: unknown = await page.evaluate((key) => {
    const list: unknown = Reflect.get(globalThis, key);
    if (!Array.isArray(list)) return [];
    const out: { loop: boolean; ms: number; poses: unknown; cuts: unknown }[] = [];
    for (const entry of list) {
      if (typeof entry !== "object" || entry === null) continue;
      const loop: unknown = Reflect.get(entry, "loop");
      const ms: unknown = Reflect.get(entry, "ms");
      const posesFn: unknown = Reflect.get(entry, "poses");
      const cutsFn: unknown = Reflect.get(entry, "cuts");
      if (typeof loop !== "boolean" || typeof ms !== "number" || typeof posesFn !== "function")
        continue;
      const cuts: unknown = typeof cutsFn === "function" ? Reflect.apply(cutsFn, entry, []) : [];
      out.push({ loop, ms, poses: Reflect.apply(posesFn, entry, []), cuts });
    }
    return out;
  }, TIMELINES);
  return toTimelineReads(raw);
}

/** Draws the page on virtual time at `fps` for `ms`, handing each frame's screenshot to `keep`. */
export async function render(
  browser: Browser,
  url: string,
  options: {
    readonly ms: number;
    readonly fps: number;
    readonly width: number;
    readonly height: number;
    readonly readyTimeoutMs?: number;
    readonly stall?: number;
    readonly posesAt?: ReadonlySet<number>;
  },
  keep: (index: number, png: Buffer) => Promise<void>,
): Promise<{
  readonly frames: number;
  readonly errors: readonly string[];
  readonly poses: Map<number, readonly TimelineRead[]>;
}> {
  const { page, guard } = await guardTab(
    browser,
    () => browser.newPage({ viewport: { width: options.width, height: options.height } }),
    "render",
    options.stall,
  );
  const errors: string[] = [];
  const poses = new Map<number, readonly TimelineRead[]>();
  page.on("pageerror", (error) => errors.push(String(error)));
  try {
    await page.addInitScript(VIRTUAL_TIME);
    await loaded(page, guard, url, errors, options.readyTimeoutMs);
    const cdp = await page.context().newCDPSession(page);
    const interval = 1000 / options.fps;
    guard.mark({ time: 0 });
    await guard.call(() => warmupFrame(cdp, interval));
    const count = frameCount(options.ms, options.fps);
    let previous: Buffer | undefined;
    for (let index = 0; index < count; index += 1) {
      const ms = (index * 1000) / options.fps;
      guard.mark({ frame: index, time: ms });
      await guard.call(() => callPage(page, "__gerakTime", [ms, true]));
      const png = await guard.call(() => captureFrame(cdp, 1000 + ms, interval, previous));
      previous = png;
      if (options.posesAt?.has(index) === true)
        poses.set(index, await guard.call(() => readTimelines(page)));
      await keep(index, png);
    }
    await guard.call(() => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0))));
    return { frames: count, errors, poses };
  } finally {
    await guard.close();
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Combines sampled frame screenshots into one labelled PNG grid. */
export async function contactSheet(
  browser: Browser,
  tiles: readonly {
    readonly label: string;
    readonly png: Buffer;
    readonly width: number;
    readonly height: number;
  }[],
  deterministic = false,
): Promise<Buffer> {
  const cols = Math.min(3, Math.max(1, tiles.length));
  const tileW = 420;
  const sheetW = cols * (tileW + 12) + 12;
  const cells = tiles
    .map((tile) => {
      if (!(tile.width > 0 && tile.height > 0))
        throw new RangeError("gerak: contactSheet width and height must be above 0");
      const tileH = Math.max(80, Math.round((tileW * tile.height) / tile.width));
      return `<div class="cell"><div class="label">${escapeHtml(tile.label)}</div><img src="data:image/png;base64,${tile.png.toString("base64")}" width="${tileW}" height="${tileH}" /></div>`;
    })
    .join("");
  const html = `<!doctype html><html><head><style>body{margin:0;background:#0b1120;color:#e2e8f0;font:12px/1.4 monospace}.grid{display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:12px;padding:12px;width:max-content}.cell{display:flex;flex-direction:column;gap:4px}.label{white-space:nowrap}img{display:block;object-fit:contain;background:#020617;outline:1px solid #334155}</style></head><body><div class="grid">${cells}</div></body></html>`;
  const page = await browser.newPage({
    viewport: { width: sheetW, height: 800 },
  });
  try {
    await page.setContent(html);
    await page.evaluate(() =>
      Promise.all([...document.images].map((img) => img.decode().catch(() => undefined))),
    );
    const sheetH = await page.evaluate(() =>
      Math.max(1, Math.ceil(document.documentElement.scrollHeight)),
    );
    await page.setViewportSize({ width: sheetW, height: sheetH });
    if (!deterministic) return await page.screenshot({ type: "png" });
    const cdp = await page.context().newCDPSession(page);
    await warmupFrame(cdp, 1000 / 60);
    return await captureFrame(cdp, 1000, 1000 / 60);
  } finally {
    await page.close();
  }
}
