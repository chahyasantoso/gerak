import type { Signal, Value } from "../core/index.ts";
import { clamp } from "../moves/math/numbers.ts";

/** Options for `scrollValue`: an optional scroll container, a tracked section, its span mode and axis. */
export interface ScrollOptions {
  /** The scrolling element; default the page. */
  readonly container?: Element;
  /** The element whose travel through the view the number measures; default the whole scroll range. */
  readonly section?: Element;
  /** `pass` (default): 0 as the section enters the view, 1 as it leaves. `pin`: 0 when its start meets the
   * view's start, 1 when its end meets the view's end. */
  readonly span?: "pass" | "pin";
  /** Which scroll axis to read: `"y"` (default) or `"x"`. */
  readonly axis?: "x" | "y";
}

/** A scroll-driven `Value` with threshold crossing listeners and a `stop` teardown. */
export interface ScrollValue {
  /** The number in `[0, 1]`, set only when it changes; a move on it spans the travel with `ms: 1`. */
  readonly value: Value;
  /** Calls `listener("forward")` when the number goes from below `at` to `at` or above, `"back"` the other way;
   * never at creation. Returns its unsubscribe. */
  cross(at: number, listener: (direction: "forward" | "back") => void): () => void;
  /** Calls `listener` with the number at once, and as each scroll changes it, before that frame is drawn: what it sets
   * shows in the same frame. A listener that throws is removed. Returns its unsubscribe. */
  onChange(listener: (n: number) => void): () => void;
  /** Removes every listener and observer; the value keeps its last number. */
  stop(): void;
}

interface ScrollAxis {
  scrollOffset(target: Element): number;
  scrollSize(target: Element): number;
  clientSize(target: Element): number;
  rectStart(rect: DOMRect): number;
  rectEnd(rect: DOMRect): number;
  rectSize(rect: DOMRect): number;
  windowSize(): number;
}

function axisOf(axis: "x" | "y"): ScrollAxis {
  switch (axis) {
    case "y":
      return {
        scrollOffset: (target) => target.scrollTop,
        scrollSize: (target) => target.scrollHeight,
        clientSize: (target) => target.clientHeight,
        rectStart: (rect) => rect.top,
        rectEnd: (rect) => rect.bottom,
        rectSize: (rect) => rect.height,
        windowSize: () => window.innerHeight,
      };
    case "x":
      return {
        scrollOffset: (target) => target.scrollLeft,
        scrollSize: (target) => target.scrollWidth,
        clientSize: (target) => target.clientWidth,
        rectStart: (rect) => rect.left,
        rectEnd: (rect) => rect.right,
        rectSize: (rect) => rect.width,
        windowSize: () => window.innerWidth,
      };
  }
}

function readScroll(options?: ScrollOptions): number {
  const container = options?.container;
  const section = options?.section;
  const axis = axisOf(options?.axis ?? "y");
  if (section === undefined) {
    const target = container ?? document.scrollingElement ?? document.documentElement;
    const range = axis.scrollSize(target) - axis.clientSize(target);
    return range <= 0 ? 0 : clamp(axis.scrollOffset(target) / range, 0, 1);
  }
  const viewRect = container?.getBoundingClientRect();
  const viewStart = viewRect !== undefined ? axis.rectStart(viewRect) : 0;
  const viewSize = viewRect !== undefined ? axis.rectSize(viewRect) : axis.windowSize();
  const viewEnd = viewRect !== undefined ? axis.rectEnd(viewRect) : viewSize;
  const rect = section.getBoundingClientRect();
  const rectStart = axis.rectStart(rect);
  const rectSize = axis.rectSize(rect);
  const span = options?.span ?? "pass";
  switch (span) {
    case "pass": {
      const denom = rectSize + viewSize;
      return denom <= 0 ? 0 : clamp((viewEnd - rectStart) / denom, 0, 1);
    }
    case "pin": {
      const denom = rectSize - viewSize;
      return denom <= 0
        ? rectStart <= viewStart
          ? 1
          : 0
        : clamp((viewStart - rectStart) / denom, 0, 1);
    }
    default: {
      const never: never = span;
      return never;
    }
  }
}

/** Drives an engine `Value` in `[0, 1]` from page, container or section scroll. */
export function scrollValue(
  engine: {
    value(initial: number): Value;
    cross(
      signal: Signal,
      at: number,
      listener: (direction: "forward" | "back") => void,
    ): () => void;
  },
  options?: ScrollOptions,
): ScrollValue {
  let current = readScroll(options);
  const value = engine.value(current);
  const stops = new Set<() => void>();
  const listeners = new Set<{ readonly fn: (n: number) => void }>();
  let stopped = false;

  const update = (): void => {
    if (stopped) return;
    const next = readScroll(options);
    if (next === current) return;
    current = next;
    let caught: { readonly error: unknown } | undefined;
    try {
      value.set(next);
    } catch (error) {
      caught = { error };
    }
    for (const entry of [...listeners]) {
      if (!listeners.has(entry)) continue;
      try {
        entry.fn(next);
      } catch (error) {
        listeners.delete(entry);
        caught ??= { error };
      }
    }
    if (caught !== undefined) throw caught.error;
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
      if (stopped) return () => {};
      const off = engine.cross(value, at, listener);
      const stop = (): void => {
        stops.delete(stop);
        off();
      };
      stops.add(stop);
      return stop;
    },
    onChange: (listener) => {
      if (stopped) return () => {};
      listener(current);
      const entry = { fn: listener };
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      listeners.clear();
      scrollTarget.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer?.disconnect();
      for (const off of [...stops]) off();
      stops.clear();
    },
  };
}

/** Reports whether the user has requested reduced motion via `prefers-reduced-motion: reduce`. */
export function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
