import { HIDDEN_OPACITY } from "../core/reader.ts";
import { registerReader, type Pose, type ReaderEntry, type Writer } from "../core/index.ts";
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
type TransformName = (typeof TRANSFORM)[number];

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

function isTransform(name: string): name is TransformName {
  return TRANSFORM.some((candidate) => candidate === name);
}

/** The pose as one CSS transform: perspective, translate/translate3d, EULER_ORDER_3D turns, then
 * scale, scaleX and scaleY. */
export function cssTransform(pose: Pose): string {
  const parts: string[] = [];
  if (pose.perspective !== undefined && Number.isFinite(pose.perspective) && pose.perspective > 0) {
    parts.push(`perspective(${pose.perspective}px)`);
  }
  if (pose.depth !== undefined) {
    parts.push(`translate3d(${pose.x ?? 0}px, ${pose.y ?? 0}px, ${pose.depth}px)`);
  } else if (pose.x !== undefined || pose.y !== undefined) {
    parts.push(`translate(${pose.x ?? 0}px, ${pose.y ?? 0}px)`);
  }
  for (const axis of TURN_AXES) {
    const key = turnKey(axis);
    const value = pose[key];
    if (value !== undefined) parts.push(`${key}(${value}deg)`);
  }
  for (const name of ["scale", "scaleX", "scaleY"] as const) {
    const value = pose[name];
    if (value !== undefined) parts.push(`${name}(${value})`);
  }
  return parts.join(" ");
}

function cssEntry(name: string, value: number): readonly [string, string] {
  switch (name) {
    case "opacity":
      return ["opacity", String(value)];
    case "z":
      return ["z-index", String(Math.round(value) || 0)];
    default:
      return [`--${name}`, String(value)];
  }
}

interface DomRecord {
  readonly n: number;
  pose: Pose;
  styled: Pose;
  transform: string;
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
function readDom(node: Element, record: DomRecord, cutCount: number): ReaderEntry {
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
};

/** A writer for HTML and SVG nodes: transforms, opacity, rounded z-index, CSS vars and optional
 * custom writers. Clears dropped properties and skips non-finite numbers. */
export function createDomWriter<N extends DomNode = DomNode>(
  options?: DomWriterOptions<N>,
): DomWriter<N> {
  const custom = options?.custom;
  let written = new WeakMap<N, Set<string>>();
  let writtenCustom = new WeakMap<N, Set<string>>();
  let records = new WeakMap<Element, DomRecord>();
  let cuts = new WeakMap<Element, number>();
  const refs = new Set<WeakRef<Element>>();
  const places = new Map<N, Comment>();
  const drawings = createDrawings((node) => {
    const opacity = records.get(node)?.styled.opacity;
    if (opacity !== undefined) node.style.opacity = String(drawings.opacity(node, opacity));
  });
  let count = 0;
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
        out[`${node.id}#${record.n}`] = readDom(node, record, cuts.get(node) ?? 0);
      }
      return out;
    },
    (node) => {
      if (!(node instanceof Element)) return undefined;
      const record = records.get(node);
      return record === undefined || !node.isConnected
        ? undefined
        : readDom(node, record, cuts.get(node) ?? 0);
    },
  );
  return {
    write: (node, given) => {
      if (disposed) throw new Error("gerak: write after dispose");
      const placeholder = places.get(node);
      if (placeholder !== undefined) {
        places.delete(node);
        if (placeholder.parentNode !== null) placeholder.replaceWith(node);
      }
      const pose: Pose = {};
      const stylePose: Pose = {};
      const nowCustom = new Set<string>();
      for (const [name, value] of Object.entries(given)) {
        if (!Number.isFinite(value)) continue;
        pose[name] = value;
        if (custom !== undefined && Object.hasOwn(custom, name)) nowCustom.add(name);
        else stylePose[name] = value;
      }
      const now = new Set<string>();
      const transform = cssTransform(stylePose);
      if (transform !== "") {
        node.style.transform = transform;
        now.add("transform");
      }
      for (const [name, value] of Object.entries(stylePose)) {
        if (isTransform(name)) continue;
        const shown = name === "opacity" ? drawings.opacity(node, value) : value;
        const [property, cssValue] = cssEntry(name, shown);
        node.style.setProperty(property, cssValue);
        now.add(property);
      }
      for (const property of written.get(node) ?? [])
        if (!now.has(property)) node.style.removeProperty(property);
      written.set(node, now);
      const record = records.get(node);
      if (record === undefined) {
        records.set(node, { n: count, pose, styled: stylePose, transform });
        refs.add(new WeakRef(node));
        count += 1;
      } else {
        record.pose = pose;
        record.styled = stylePose;
        record.transform = transform;
      }
      if (custom !== undefined) {
        for (const name of nowCustom) custom[name]?.(node, pose[name], pose);
        for (const name of writtenCustom.get(node) ?? [])
          if (!nowCustom.has(name)) custom[name]?.(node, undefined, pose);
        writtenCustom.set(node, nowCustom);
      }
    },
    cut: (node) => {
      if (disposed) return;
      cuts.set(node, (cuts.get(node) ?? 0) + 1);
    },
    detach: (node, detachOptions) => {
      if (disposed) return;
      if (detachOptions?.keep) {
        if (places.has(node)) return;
        if (node.parentNode !== null) {
          const placeholder = document.createComment("");
          node.replaceWith(placeholder);
          places.set(node, placeholder);
        }
        return;
      }
      const placeholder = places.get(node);
      if (placeholder !== undefined) {
        placeholder.remove();
        places.delete(node);
      }
      records.delete(node);
      drawings.set(node, "auto");
      node.remove();
    },
    drawing: (node, drawing) => {
      if (disposed) throw new Error("gerak: drawing after dispose");
      drawings.set(node, drawing);
    },
    dispose: () => {
      if (disposed) return;
      for (const placeholder of places.values()) placeholder.remove();
      places.clear();
      drawings.dispose();
      unregister();
      refs.clear();
      records = new WeakMap();
      written = new WeakMap();
      writtenCustom = new WeakMap();
      cuts = new WeakMap();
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

export { createCanvasWriter, type CanvasWriter, type CanvasWriterOptions } from "./canvas.ts";
export { drag, type DragNode, type DragOptions, type DragPoint, type DragTarget } from "./drag.ts";
export { place, relayout, type PlaceOptions, type Point, type RelayoutOptions } from "./layout.ts";
export { pauseWhenHidden } from "./hidden.ts";
export { ready } from "./ready.ts";
export { obeyReducedMotion, reducedMotion } from "./reduced.ts";
export { scrollValue, type ScrollOptions, type ScrollValue } from "./scroll.ts";
export { scrubber, type ScrubberOptions } from "./scrubber.ts";
export { splitText, type SplitTextBy, type SplitTextOptions } from "./text.ts";
