import { HIDDEN_OPACITY } from "../core/reader.ts";
import {
  registerReader,
  type DetachOptions,
  type Pose,
  type ReaderEntry,
  type Writer,
} from "../core/index.ts";
import { createNodeTracker } from "../core/writer-state.ts";
import { EULER_ORDER_3D } from "../moves/math/space3d.ts";
import { createDrawings, type DomNode, type Drawing } from "./drawing.ts";

export { createFrameClock } from "./clock.ts";
export { isDomNode, type DomNode, type Drawing } from "./drawing.ts";
export type { FrameGap, FrameReport, PartReport, SlowFrame } from "./frame-report.ts";
export {
  createFrameRecorder,
  showFrames,
  type FrameRecorder,
  type FrameRecorderOptions,
} from "./recorder.ts";

const TRANSFORM = [
  "x",
  "y",
  "depth",
  "perspective",
  "rotate",
  "rotateX",
  "rotateY",
  "scale",
  "scaleX",
  "scaleY",
] as const;
const TRANSFORM_SET: ReadonlySet<string> = new Set(TRANSFORM);
const SCALE_KEYS = ["scale", "scaleX", "scaleY"] as const;

type TurnAxis = "X" | "Y" | "Z";
type TurnKey = "rotate" | "rotateX" | "rotateY";

const TURN_AXES: readonly TurnAxis[] = [...EULER_ORDER_3D].flatMap((letter): TurnAxis[] =>
  letter === "X" || letter === "Y" || letter === "Z" ? [letter] : [],
);

function turnKey(axis: TurnAxis): TurnKey {
  switch (axis) {
    case "X":
      return "rotateX";
    case "Y":
      return "rotateY";
    case "Z":
      return "rotate";
  }
}

const TURN_KEYS: readonly TurnKey[] = TURN_AXES.map(turnKey);

/** The pose as one CSS transform: perspective, translate/translate3d, EULER_ORDER_3D turns, then
 * scale, scaleX and scaleY. */
export function cssTransform(pose: Pose): string {
  let out = "";
  if (pose.perspective !== undefined && Number.isFinite(pose.perspective) && pose.perspective > 0) {
    out = `perspective(${pose.perspective}px)`;
  }
  if (pose.depth !== undefined) {
    const part = `translate3d(${pose.x ?? 0}px, ${pose.y ?? 0}px, ${pose.depth}px)`;
    out = out === "" ? part : `${out} ${part}`;
  } else if (pose.x !== undefined || pose.y !== undefined) {
    const part = `translate(${pose.x ?? 0}px, ${pose.y ?? 0}px)`;
    out = out === "" ? part : `${out} ${part}`;
  }
  for (const key of TURN_KEYS) {
    const value = pose[key];
    if (value !== undefined) {
      const part = `${key}(${value}deg)`;
      out = out === "" ? part : `${out} ${part}`;
    }
  }
  for (const name of SCALE_KEYS) {
    const value = pose[name];
    if (value !== undefined) {
      const part = `${name}(${value})`;
      out = out === "" ? part : `${out} ${part}`;
    }
  }
  return out;
}

interface DomRecord<N extends DomNode> {
  readonly node: N;
  pose: Pose;
  styled: Pose;
  transform: string;
  written: Set<string>;
  writtenCustom: Set<string> | undefined;
}

/** True when the pose leaves a node shown: no opacity written, or one above 0. */
function poseShows(pose: Pose): boolean {
  return pose.opacity === undefined || pose.opacity > 0;
}

function matrixDiffers(drawn: string, written: string): boolean {
  try {
    const a = new DOMMatrix(drawn === "none" ? "" : drawn).toFloat64Array();
    const b = new DOMMatrix(written).toFloat64Array();
    return a.some((value, i) => Math.abs(value - (b[i] ?? 0)) > 0.01);
  } catch {
    return false;
  }
}

function animationName(animation: Animation): string {
  if (typeof CSSTransition !== "undefined" && animation instanceof CSSTransition)
    return `the CSS transition on ${animation.transitionProperty}`;
  if (typeof CSSAnimation !== "undefined" && animation instanceof CSSAnimation)
    return `the CSS animation "${animation.animationName}"`;
  return animation.id === "" ? "a script's animation" : `the script animation "${animation.id}"`;
}

/** Which of the node's own animations set `property` now, as the end of a reason; empty when none does. */
function setBy(node: Element, property: "opacity" | "transform"): string {
  const names = node.getAnimations().flatMap((animation) => {
    const effect = animation.effect;
    if (!(effect instanceof KeyframeEffect) || effect.getComputedTiming().progress === null)
      return [];
    return effect.getKeyframes().some((frame) => property in frame)
      ? [animationName(animation)]
      : [];
  });
  return names.length === 0 ? "" : `, set by ${names.join(" and ")}`;
}

/** Reads a written DOM node: its centre, size, opacity up the chain, and why it differs from its pose. */
function readDom<N extends DomNode>(
  node: Element,
  record: DomRecord<N>,
  cutCount: number,
): ReaderEntry {
  const box = node.getBoundingClientRect();
  let shown = box.width > 0 && box.height > 0;
  let opacity = 1;
  let undisplayed = false;
  for (let at: Element | null = node; at !== null; at = at.parentElement) {
    const style = getComputedStyle(at);
    const own = Number(style.opacity);
    if (Number.isFinite(own)) opacity *= own;
    if (style.display === "none") undisplayed = true;
    if (style.display === "none" || style.visibility === "hidden") shown = false;
  }
  if (opacity < HIDDEN_OPACITY) shown = false;
  const style = getComputedStyle(node);
  const reasons: string[] = [];
  const wrote = record.styled.opacity;
  if (wrote !== undefined && Math.abs(Number(style.opacity) - wrote) > 0.02)
    reasons.push(`its opacity is ${style.opacity}, written ${wrote}${setBy(node, "opacity")}`);
  if (record.transform !== "" && matrixDiffers(style.transform, record.transform))
    reasons.push(
      `its transform is ${style.transform}, written ${record.transform}${setBy(node, "transform")}`,
    );
  if (undisplayed && poseShows(record.pose)) reasons.push("display is none on it or an ancestor");
  const entry = {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    width: box.width,
    height: box.height,
    opacity,
    hidden: !shown,
    pose: { ...record.pose },
    surface: node,
    cuts: cutCount,
  };
  return reasons.length === 0 ? entry : { ...entry, differs: reasons.join("; ") };
}

export type PropertyWriter<N extends DomNode = DomNode> = (
  node: N,
  value: number | undefined,
  pose: Pose,
) => void;

export interface DomWriterOptions<N extends DomNode = DomNode> {
  readonly custom?: Readonly<Record<string, PropertyWriter<N>>>;
}

export type DomWriter<N extends DomNode = DomNode> = Writer<N> & {
  /** Sets when the browser draws `node`, a node the engine writes or any other; it holds until it is set again. */
  drawing(node: N, drawing: Drawing): void;
  /** Registers or replaces custom pose key writers for subsequent writes. */
  addCustom(writers: Readonly<Record<string, PropertyWriter<N>>>): void;
};

/** A writer for HTML and SVG nodes: transforms, opacity, rounded z-index, CSS vars and optional
 * custom writers. Clears dropped properties and skips non-finite numbers. */
export function createDomWriter<N extends DomNode = DomNode>(
  options?: DomWriterOptions<N>,
): DomWriter<N> {
  const customs = new Map<string, PropertyWriter<N>>(
    options?.custom === undefined ? undefined : Object.entries(options.custom),
  );
  let records = new WeakMap<Element, DomRecord<N>>();
  const refs = new Set<WeakRef<N>>();
  const tracker = createNodeTracker<N, Comment>();
  const drawings = createDrawings((node) => {
    const opacity = records.get(node)?.styled.opacity;
    if (opacity !== undefined) node.style.opacity = String(drawings.opacity(node, opacity));
  });
  let disposed = false;
  const unregister = registerReader(
    (names) => {
      const wanted = new Set(names);
      const out: Record<string, ReaderEntry> = {};
      for (const ref of refs) {
        const node = ref.deref();
        const record = node === undefined ? undefined : records.get(node);
        if (node === undefined || record === undefined || !node.isConnected) {
          refs.delete(ref);
          continue;
        }
        if (node.id === "" || !wanted.has(node.id)) continue;
        out[`${node.id}#${tracker.labelOf(node) ?? 0}`] = readDom(node, record, tracker.cuts(node));
      }
      return out;
    },
    (node) => {
      if (!(node instanceof Element)) return undefined;
      const record = records.get(node);
      return record === undefined || !node.isConnected
        ? undefined
        : readDom(node, record, tracker.cuts(record.node));
    },
  );
  return {
    write: (node, given) => {
      if (disposed) throw new Error("gerak: write after dispose");
      const placeholder = tracker.take(node);
      if (placeholder !== undefined && placeholder.parentNode !== null) {
        placeholder.replaceWith(node);
      }
      const record = records.get(node);
      const prevWritten = record?.written;
      const prevWrittenCustom = record?.writtenCustom;
      const pose: Pose = {};
      const stylePose: Pose = {};
      const now = new Set<string>();
      const nowCustom = customs.size > 0 ? new Set<string>() : undefined;
      let hasTransform = false;
      for (const name in given) {
        if (!Object.hasOwn(given, name)) continue;
        const value = given[name];
        if (value === undefined || !Number.isFinite(value)) continue;
        pose[name] = value;
        if (nowCustom !== undefined && customs.has(name)) {
          nowCustom.add(name);
          continue;
        }
        stylePose[name] = value;
        if (TRANSFORM_SET.has(name)) {
          hasTransform = true;
          continue;
        }
        let property: string;
        let cssValue: string;
        switch (name) {
          case "opacity":
            property = "opacity";
            cssValue = String(drawings.opacity(node, value));
            break;
          case "z":
            property = "z-index";
            cssValue = String(Math.round(value) || 0);
            break;
          default:
            property = `--${name}`;
            cssValue = String(value);
            break;
        }
        node.style.setProperty(property, cssValue);
        now.add(property);
      }
      const transform = hasTransform ? cssTransform(stylePose) : "";
      if (transform !== "") {
        if (record === undefined || transform !== record.transform) {
          node.style.transform = transform;
        }
        now.add("transform");
      }
      if (prevWritten !== undefined) {
        for (const property of prevWritten) {
          if (!now.has(property)) node.style.removeProperty(property);
        }
      }
      let active: DomRecord<N>;
      if (record === undefined) {
        tracker.label(node);
        active = {
          node,
          pose,
          styled: stylePose,
          transform,
          written: now,
          writtenCustom: undefined,
        };
        records.set(node, active);
        refs.add(new WeakRef(node));
      } else {
        record.pose = pose;
        record.styled = stylePose;
        record.transform = transform;
        record.written = now;
        active = record;
      }
      if (nowCustom !== undefined) {
        for (const name of nowCustom) customs.get(name)?.(node, pose[name], pose);
      }
      if (prevWrittenCustom !== undefined) {
        for (const name of prevWrittenCustom) {
          if (nowCustom === undefined || !nowCustom.has(name)) {
            customs.get(name)?.(node, undefined, pose);
          }
        }
      }
      active.writtenCustom = nowCustom;
    },
    cut: (node) => {
      if (disposed) return;
      tracker.cut(node);
    },
    detach: (node, detachOptions) => {
      if (disposed) return;
      if (detachOptions?.keep) {
        if (tracker.hasKept(node)) return;
        if (node.parentNode !== null) {
          const placeholder = document.createComment("");
          node.replaceWith(placeholder);
          tracker.keep(node, placeholder);
        }
        return;
      }
      const placeholder = tracker.take(node);
      if (placeholder !== undefined) placeholder.remove();
      tracker.forget(node);
      records.delete(node);
      drawings.set(node, "auto");
      node.remove();
    },
    drawing: (node, drawing) => {
      if (disposed) throw new Error("gerak: drawing after dispose");
      drawings.set(node, drawing);
    },
    addCustom: (writers) => {
      if (disposed) throw new Error("gerak: addCustom after dispose");
      for (const name in writers) {
        if (!Object.hasOwn(writers, name)) continue;
        const writer = writers[name];
        if (writer !== undefined) customs.set(name, writer);
      }
    },
    dispose: () => {
      if (disposed) return;
      for (const [, placeholder] of tracker.kept()) placeholder.remove();
      tracker.clear();
      drawings.dispose();
      unregister();
      refs.clear();
      records = new WeakMap();
      disposed = true;
    },
  };
}

/** Combines writers into one writer that forwards write, detach, optional cut, flush and dispose in order. */
export function composeWriters<N>(...writers: readonly Writer<N>[]): Writer<N> {
  let disposed = false;
  const composed: { -readonly [K in keyof Writer<N>]: Writer<N>[K] } = {
    write: (node, pose) => {
      if (disposed) throw new Error("gerak: write after dispose");
      for (const writer of writers) writer.write(node, pose);
    },
    detach: (node, options) => {
      for (const writer of writers) writer.detach(node, options);
    },
  };
  if (writers.some((writer) => writer.cut !== undefined)) {
    composed.cut = (node) => {
      for (const writer of writers) writer.cut?.(node);
    };
  }
  if (writers.some((writer) => writer.flush !== undefined)) {
    composed.flush = () => {
      for (const writer of writers) writer.flush?.();
    };
  }
  if (writers.some((writer) => writer.dispose !== undefined)) {
    composed.dispose = () => {
      if (disposed) return;
      disposed = true;
      for (const writer of new Set(writers)) writer.dispose?.();
    };
  }
  return composed;
}

/** Routes each node's writes, cuts and detaches to `a` when `is(node)` holds, else `b`, and flushes
 * or disposes `a` then `b`. */
export function routeWriters<A, B>(
  is: (node: A | B) => node is A,
  a: Writer<A>,
  b: Writer<B>,
): Writer<A | B> {
  let disposed = false;
  const routed: { -readonly [K in keyof Writer<A | B>]: Writer<A | B>[K] } = {
    write: (node, pose) => {
      if (disposed) throw new Error("gerak: write after dispose");
      if (is(node)) a.write(node, pose);
      else b.write(node, pose);
    },
    detach: (node, options) => {
      if (is(node)) a.detach(node, options);
      else b.detach(node, options);
    },
  };
  if (a.cut !== undefined || b.cut !== undefined) {
    routed.cut = (node) => {
      if (is(node)) a.cut?.(node);
      else b.cut?.(node);
    };
  }
  if (a.flush !== undefined || b.flush !== undefined) {
    routed.flush = () => {
      a.flush?.();
      b.flush?.();
    };
  }
  if (a.dispose !== undefined || b.dispose !== undefined) {
    routed.dispose = () => {
      if (disposed) return;
      disposed = true;
      a.dispose?.();
      if (!Object.is(a, b)) b.dispose?.();
    };
  }
  return routed;
}

export interface WriterRouter<N = unknown> extends Writer<N> {
  add<T extends N>(is: (node: N) => node is T, writer: Writer<T>): () => void;
  add(is: (node: N) => boolean, writer: Writer<N>): () => void;
}

interface Route<N> {
  readonly key: object;
  readonly tryWrite: (node: N, pose: Pose) => boolean;
  readonly tryCut: (node: N) => boolean;
  readonly tryDetach: (node: N, options?: DetachOptions) => boolean;
  readonly flush: (() => void) | undefined;
  readonly dispose: (() => void) | undefined;
}

/** Creates a writer that dispatches to routes registered in order, deduplicating flush and dispose. */
export function createWriterRouter<N = unknown>(): WriterRouter<N> {
  const routes: Route<N>[] = [];
  let disposed = false;

  function add<T extends N>(is: (node: N) => node is T, writer: Writer<T>): () => void;
  function add(is: (node: N) => boolean, writer: Writer<N>): () => void;
  function add(is: (node: N) => boolean, writer: Writer<never> | Writer<N>): () => void {
    if (disposed) throw new Error("gerak: add after dispose");
    const route: Route<N> = {
      key: writer,
      tryWrite: (node, pose) => {
        if (!is(node)) return false;
        Reflect.apply(writer.write, writer, [node, pose]);
        return true;
      },
      tryCut: (node) => {
        if (!is(node)) return false;
        if (writer.cut !== undefined) Reflect.apply(writer.cut, writer, [node]);
        return true;
      },
      tryDetach: (node, options) => {
        if (!is(node)) return false;
        Reflect.apply(writer.detach, writer, options === undefined ? [node] : [node, options]);
        return true;
      },
      flush: writer.flush === undefined ? undefined : () => writer.flush?.(),
      dispose: writer.dispose === undefined ? undefined : () => writer.dispose?.(),
    };
    routes.push(route);
    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      const index = routes.indexOf(route);
      if (index !== -1) routes.splice(index, 1);
    };
  }

  return {
    add,
    write: (node, pose) => {
      if (disposed) throw new Error("gerak: write after dispose");
      for (const route of routes) {
        if (route.tryWrite(node, pose)) return;
      }
      throw new TypeError("gerak: no writer matched node");
    },
    cut: (node) => {
      if (disposed) return;
      for (const route of routes) {
        if (route.tryCut(node)) return;
      }
    },
    detach: (node, options) => {
      if (disposed) return;
      for (const route of routes) {
        if (route.tryDetach(node, options)) return;
      }
    },
    flush: () => {
      if (disposed) return;
      const seen = new Set<object>();
      for (const route of routes) {
        if (route.flush === undefined || seen.has(route.key)) continue;
        seen.add(route.key);
        route.flush();
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      const snapshot = routes.splice(0);
      const seen = new Set<object>();
      for (const route of snapshot) {
        if (route.dispose === undefined || seen.has(route.key)) continue;
        seen.add(route.key);
        route.dispose();
      }
    },
  };
}

export { createCanvasWriter, type CanvasWriter, type CanvasWriterOptions } from "./canvas.ts";
export { drag, type DragNode, type DragOptions, type DragPoint, type DragTarget } from "./drag.ts";
export { place, relayout, type PlaceOptions, type Point, type RelayoutOptions } from "./layout.ts";
export { pauseWhenHidden } from "./hidden.ts";
export { ready } from "./ready.ts";
export { obeyReducedMotion, reducedMotion } from "./reduced.ts";
export { scrollValue, type ScrollOptions, type ScrollValue } from "./scroll.ts";
export { scrubber, type ScrubberOptions } from "./scrubber.ts";
export { splitText, type SplitTextBy, type SplitTextOptions } from "./text.ts";
