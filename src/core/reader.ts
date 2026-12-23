import type { Pose } from "./types.ts";

/** Global key holding the list of page-side readers for `gerak check`, `replay` and probes. */
export const READERS = "__gerakReaders";

/** Global key holding the list of timelines for `gerak render --loop`. */
export const TIMELINES = "__gerakTimelines";

/** Global key set to true on a page whose `performance.now()` a tool sets. */
export const VIRTUAL_TIME_FLAG = "__gerakVirtualTime";

/** A node drawn at an opacity below this reads hidden, for every reader and the page check. */
export const HIDDEN_OPACITY = 0.05;

/** How one written node is drawn, as its writer reads it. */
export interface ReaderEntry {
  /** Centre of the drawn box, in viewport CSS px. */
  readonly x: number;
  readonly y: number;
  /** Size of the drawn box, in viewport CSS px. */
  readonly width: number;
  readonly height: number;
  /** Drawn opacity. */
  readonly opacity: number;
  readonly hidden: boolean;
  /** The last pose its writer wrote. */
  readonly pose: Pose;
  /** The element that draws it: the DOM node itself or the writer's canvas. */
  readonly surface: object;
  /** Why its drawn state is not its written pose, when it is not. */
  readonly differs?: string;
  /** How many cuts its writer has recorded for this node. */
  readonly cuts?: number;
}

/** Reads the written nodes with the given names, keyed `name#n`; `#n` keeps same-named nodes apart. */
export type Reader = (names: readonly string[]) => Record<string, ReaderEntry>;

/** Reads one written node by itself, or gives `undefined` when this writer did not write it. */
export type NodeReader = (node: object) => ReaderEntry | undefined;

/** Adds a reader, and optionally a single-node reader, to `globalThis`; returns a function that removes it. */
export function registerReader(reader: Reader, readNode?: NodeReader): () => void {
  const entry = readNode === undefined ? { read: reader } : { read: reader, node: readNode };
  const existing: unknown = Reflect.get(globalThis, READERS);
  if (Array.isArray(existing)) existing.push(entry);
  else Reflect.set(globalThis, READERS, [entry]);
  return () => {
    const list: unknown = Reflect.get(globalThis, READERS);
    if (!Array.isArray(list)) return;
    const index = list.indexOf(entry);
    if (index !== -1) list.splice(index, 1);
  };
}

/** A timeline entry registered on `globalThis` for loop seam checks. */
export interface TimelineEntry {
  readonly ms: number;
  readonly loop: boolean;
  poses(): Record<string, Pose>;
  cuts(): string[];
}

/** Adds a timeline entry to `globalThis`; returns a function that removes it. */
export function registerTimeline(entry: TimelineEntry): () => void {
  const existing: unknown = Reflect.get(globalThis, TIMELINES);
  if (Array.isArray(existing)) existing.push(entry);
  else Reflect.set(globalThis, TIMELINES, [entry]);
  return () => {
    const list: unknown = Reflect.get(globalThis, TIMELINES);
    if (!Array.isArray(list)) return;
    const index = list.indexOf(entry);
    if (index !== -1) list.splice(index, 1);
  };
}
