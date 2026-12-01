import type { Value } from "../core/index.ts";

/** Options for `scrollValue`: an optional scroll container, a tracked section and its span mode. */
export interface ScrollOptions {
  /** The scrolling element; default the page. */
  readonly container?: Element;
  /** The element whose travel through the view the number measures; default the whole scroll range. */
  readonly section?: Element;
  /** `pass`: 0 as the section enters the view's bottom, 1 as it leaves its top (default). `pin`: 0 when its top
   * meets the view's top, 1 when its bottom meets the view's bottom, where a sticky child stays pinned. */
  readonly span?: "pass" | "pin";
}

/** A scroll-driven `Value` with threshold crossing listeners and a `stop` teardown. */
export interface Scroll {
  /** The number in `[0, 1]`, set only when it changes; a move on it spans the travel with `ms: 1`. */
  readonly value: Value;
  /** Calls `listener("forward")` when the number goes from below `at` to `at` or above, `"back"` the other way;
   * never at creation. Returns its unsubscribe. */
  cross(at: number, listener: (direction: "forward" | "back") => void): () => void;
  /** Removes every listener and observer; the value keeps its last number. */
  stop(): void;
}

interface Crossing {
  readonly at: number;
  readonly listener: (direction: "forward" | "back") => void;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function readScroll(options?: ScrollOptions): number {
  const container = options?.container;
  const section = options?.section;
  if (section === undefined) {
    const target = container ?? document.scrollingElement ?? document.documentElement;
    const range = target.scrollHeight - target.clientHeight;
    return range <= 0 ? 0 : clamp01(target.scrollTop / range);
  }
  const view =
    container !== undefined
      ? container.getBoundingClientRect()
      : { top: 0, bottom: window.innerHeight, height: window.innerHeight };
  const rect = section.getBoundingClientRect();
  const span = options?.span ?? "pass";
  switch (span) {
    case "pass": {
      const denom = rect.height + view.height;
      return denom <= 0 ? 0 : clamp01((view.bottom - rect.top) / denom);
    }
    case "pin": {
      const denom = rect.height - view.height;
      return denom <= 0 ? (rect.top <= view.top ? 1 : 0) : clamp01((view.top - rect.top) / denom);
    }
    default: {
      const never: never = span;
      return never;
    }
  }
}

/** Drives an engine `Value` in `[0, 1]` from vertical page, container or section scroll. */
export function scrollValue(
  engine: { value(initial: number): Value },
  options?: ScrollOptions,
): Scroll {
  let current = readScroll(options);
  const value = engine.value(current);
  const crossings = new Set<Crossing>();
  let stopped = false;

  const update = (): void => {
    if (stopped) return;
    const next = readScroll(options);
    if (next === current) return;
    const prev = current;
    current = next;
    try {
      value.set(next);
    } finally {
      for (const entry of [...crossings]) {
        if (prev < entry.at && next >= entry.at) entry.listener("forward");
        else if (prev >= entry.at && next < entry.at) entry.listener("back");
      }
    }
  };

  const scrollTarget: EventTarget = options?.container ?? window;
  scrollTarget.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update, { passive: true });

  let observer: ResizeObserver | undefined;
  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(update);
    const observed = new Set<Element>();
    if (document.documentElement !== null) observed.add(document.documentElement);
    if (options?.container !== undefined) observed.add(options.container);
    if (options?.section !== undefined) observed.add(options.section);
    for (const target of observed) observer.observe(target);
  }

  return {
    value,
    cross: (at, listener) => {
      const entry: Crossing = { at, listener };
      if (!stopped) crossings.add(entry);
      return () => {
        crossings.delete(entry);
      };
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      scrollTarget.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer?.disconnect();
      crossings.clear();
    },
  };
}

/** Reports whether the user has requested reduced motion via `prefers-reduced-motion: reduce`. */
export function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
