import { isRecord, rounded } from "./finding.ts";

export interface BootLongTasks {
  readonly count: number;
  readonly maxMs: number;
  readonly blockingMs: number;
}

export interface BootResource {
  readonly url: string;
  readonly type: string;
  readonly bytes: number;
}

export interface BootTransfer {
  readonly bytes: number;
  readonly requests: number;
  readonly byType: Readonly<Record<string, number>>;
  readonly largest: readonly BootResource[];
}

export interface BootLcp {
  readonly ms: number;
  readonly element: string;
}

export interface BootNonComposited {
  readonly element: string;
  readonly property: string;
  readonly animation: string;
}

export interface BootDiagnostics {
  readonly longTasks: BootLongTasks;
  readonly transfer: BootTransfer;
  readonly lcp?: BootLcp;
  readonly nonComposited: readonly BootNonComposited[];
}

const LONG_TASK_THRESHOLD_MS = 50;
const MAX_LARGEST = 5;
const MAX_NON_COMPOSITED = 20;

const KEYFRAME_META = ["offset", "computedOffset", "easing", "composite"] as const;
const COMPOSITED_PROPERTIES = [
  "transform",
  "opacity",
  "translate",
  "scale",
  "rotate",
  "offsetPath",
  "offsetDistance",
  "offsetRotate",
  "offsetAnchor",
  "offsetPosition",
] as const;

/** Installs startup observers and exposes `window.__gerakReadBoot()` to read and stop them. */
export const BOOT_OBSERVER = `(() => {
  const longThreshold = ${LONG_TASK_THRESHOLD_MS};
  const maxLargest = ${MAX_LARGEST};
  const maxNonComposited = ${MAX_NON_COMPOSITED};
  const metaKeys = new Set(${JSON.stringify(KEYFRAME_META)});
  const compositedKeys = new Set(${JSON.stringify(COMPOSITED_PROPERTIES)});

  const labelOf = (el) => {
    if (!(el instanceof Element)) return "";
    let label = el.tagName.toLowerCase();
    if (el.id) label += "#" + el.id;
    else if (el.classList && el.classList.length > 0) label += "." + el.classList[0];
    return label;
  };

  const urlOf = (raw) => {
    if (typeof raw !== "string") return "";
    if (raw.startsWith("data:")) return raw.length > 64 ? raw.slice(0, 64) + "..." : raw;
    try {
      const parsed = new URL(raw, location.href);
      if (parsed.origin === location.origin) return parsed.pathname + parsed.search;
      return parsed.origin + parsed.pathname;
    } catch {
      return raw.length > 128 ? raw.slice(0, 128) + "..." : raw;
    }
  };

  const longTasks = [];
  let lcp = undefined;
  let longTaskObserver = undefined;
  let lcpObserver = undefined;

  const recordLongTasks = (entries) => {
    for (const entry of entries) {
      if (
        typeof entry.duration === "number" &&
        Number.isFinite(entry.duration) &&
        entry.duration > longThreshold
      )
        longTasks.push(entry.duration);
    }
  };

  const recordLcp = (entries) => {
    for (const entry of entries) {
      if (typeof entry.startTime === "number" && Number.isFinite(entry.startTime))
        lcp = { ms: entry.startTime, element: labelOf(entry.element) };
    }
  };

  const supported =
    typeof PerformanceObserver !== "undefined" &&
    Array.isArray(PerformanceObserver.supportedEntryTypes)
      ? PerformanceObserver.supportedEntryTypes
      : [];

  if (supported.includes("longtask")) {
    longTaskObserver = new PerformanceObserver((list) => recordLongTasks(list.getEntries()));
    try {
      longTaskObserver.observe({ type: "longtask", buffered: true });
    } catch {
      longTaskObserver = undefined;
    }
  }

  if (supported.includes("largest-contentful-paint")) {
    lcpObserver = new PerformanceObserver((list) => recordLcp(list.getEntries()));
    try {
      lcpObserver.observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      lcpObserver = undefined;
    }
  }

  window.__gerakReadBoot = () => {
    if (longTaskObserver) {
      recordLongTasks(longTaskObserver.takeRecords());
      longTaskObserver.disconnect();
      longTaskObserver = undefined;
    }
    if (lcpObserver) {
      recordLcp(lcpObserver.takeRecords());
      lcpObserver.disconnect();
      lcpObserver = undefined;
    }

    let maxMs = 0;
    let blockingMs = 0;
    for (const duration of longTasks) {
      if (duration > maxMs) maxMs = duration;
      blockingMs += Math.max(0, duration - longThreshold);
    }

    const navEntries = performance.getEntriesByType("navigation");
    const resEntries = performance.getEntriesByType("resource");
    let totalBytes = 0;
    let requests = 0;
    const byType = Object.create(null);
    const sized = [];
    for (const entry of [...navEntries, ...resEntries]) {
      const rawBytes = entry.transferSize > 0 ? entry.transferSize : entry.encodedBodySize || 0;
      const bytes =
        typeof rawBytes === "number" && Number.isFinite(rawBytes) && rawBytes > 0 ? rawBytes : 0;
      const type = entry.entryType === "navigation" ? "document" : entry.initiatorType || "other";
      totalBytes += bytes;
      requests += 1;
      byType[type] = (byType[type] || 0) + bytes;
      if (bytes > 0) sized.push({ url: urlOf(entry.name), type, bytes });
    }
    sized.sort((a, b) => b.bytes - a.bytes);
    const largest = sized.slice(0, maxLargest);

    const nonComposited = [];
    const seen = new Set();
    const animations = typeof document.getAnimations === "function" ? document.getAnimations() : [];
    for (const anim of animations) {
      if (nonComposited.length >= maxNonComposited) break;
      const effect = anim.effect;
      if (typeof KeyframeEffect === "undefined" || !(effect instanceof KeyframeEffect)) continue;
      if (effect.getComputedTiming().progress === null) continue;
      const element = labelOf(effect.target);
      const animation =
        typeof CSSAnimation !== "undefined" && anim instanceof CSSAnimation
          ? anim.animationName || anim.id || "script animation"
          : typeof CSSTransition !== "undefined" && anim instanceof CSSTransition
            ? anim.transitionProperty || anim.id || "script animation"
            : anim.id || "script animation";
      for (const frame of effect.getKeyframes()) {
        if (nonComposited.length >= maxNonComposited) break;
        for (const property of Object.keys(frame)) {
          if (nonComposited.length >= maxNonComposited) break;
          if (
            metaKeys.has(property) ||
            compositedKeys.has(property) ||
            frame[property] === undefined
          )
            continue;
          const key = element + "\\0" + property + "\\0" + animation;
          if (seen.has(key)) continue;
          seen.add(key);
          nonComposited.push({ element, property, animation });
        }
      }
    }

    const out = {
      longTasks: { count: longTasks.length, maxMs, blockingMs },
      transfer: { bytes: totalBytes, requests, byType, largest },
      nonComposited,
    };
    if (lcp !== undefined) out.lcp = lcp;
    return out;
  };
})();`;

function nonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
}

function nonNegativeMs(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? rounded(value, 0.1)
    : 0;
}

function toLcp(value: unknown): BootLcp | undefined {
  if (!isRecord(value)) return undefined;
  const { ms, element } = value;
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0 || typeof element !== "string")
    return undefined;
  return { ms: rounded(ms, 0.1), element };
}

function toLargest(value: unknown): BootResource[] {
  if (!Array.isArray(value)) return [];
  const out: BootResource[] = [];
  for (const entry of value) {
    if (out.length >= MAX_LARGEST) break;
    if (!isRecord(entry)) continue;
    const { url, type, bytes } = entry;
    if (
      typeof url !== "string" ||
      typeof type !== "string" ||
      typeof bytes !== "number" ||
      !Number.isFinite(bytes) ||
      bytes < 0
    )
      continue;
    out.push({ url, type, bytes: Math.round(bytes) });
  }
  return out;
}

function toNonComposited(value: unknown): BootNonComposited[] {
  if (!Array.isArray(value)) return [];
  const out: BootNonComposited[] = [];
  for (const entry of value) {
    if (out.length >= MAX_NON_COMPOSITED) break;
    if (!isRecord(entry)) continue;
    const { element, property, animation } = entry;
    if (
      typeof element !== "string" ||
      typeof property !== "string" ||
      typeof animation !== "string"
    )
      continue;
    out.push({ element, property, animation });
  }
  return out;
}

/** Validates and normalizes the raw startup payload returned by `window.__gerakReadBoot()`. */
export function toBootDiagnostics(raw: unknown): BootDiagnostics {
  const root = isRecord(raw) ? raw : {};
  const rawLong = isRecord(root.longTasks) ? root.longTasks : {};
  const rawTransfer = isRecord(root.transfer) ? root.transfer : {};
  const byType: Record<string, number> = {};
  if (isRecord(rawTransfer.byType)) {
    for (const [key, value] of Object.entries(rawTransfer.byType)) {
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        Object.defineProperty(byType, key, {
          value: Math.round(value),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
  }
  const lcp = toLcp(root.lcp);
  return {
    longTasks: {
      count: nonNegativeInt(rawLong.count),
      maxMs: nonNegativeMs(rawLong.maxMs),
      blockingMs: nonNegativeMs(rawLong.blockingMs),
    },
    transfer: {
      bytes: nonNegativeInt(rawTransfer.bytes),
      requests: nonNegativeInt(rawTransfer.requests),
      byType,
      largest: toLargest(rawTransfer.largest),
    },
    ...(lcp === undefined ? {} : { lcp }),
    nonComposited: toNonComposited(root.nonComposited),
  };
}
