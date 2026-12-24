/** A number per property: x, y, rotate, scale, opacity or any custom name, as an offset from layout. */
export type Pose = Record<string, number>;

/** When a run began (clock ms), the pose it began from, and the speed there in units per second. */
export interface Start {
  readonly at: number;
  /** Every key the move returns; one nothing has written is its identity (1 for scales and opacity, else 0). */
  readonly pose: Pose;
  readonly speed: Pose;
  /** The mode of the run's lane: an `add` lane's pose is an offset whose neutral is each key's identity. */
  readonly mode: LaneMode;
}

/** A pure function of the run's own time `t` in ms; it returns `null` once the run is finished. */
export type Move<P> = (t: number, start: Start, params: P, world: World) => Pose | null;

/** What a move may read beyond its own run: other elements, by the engine that runs it. */
export interface World {
  /** The pose `element` shows at clock time `time`. Throws for a time older than the engine keeps. */
  poseOf(element: { readonly id: number }, time: number): Pose;
  /** The elements in `group` now, in the order they joined. */
  membersOf?(group: { readonly id: number }): readonly { readonly id: number }[];
  /** Whether the page shows reduced motion now. The engine stills a run by itself; only a move that reads other
   * elements, which it leaves alone, needs to ask. */
  readonly reduced?: boolean;
}

export interface Clock {
  now(): number;
  schedule(tick: () => void): void;
}

/** With `keep`, the writer takes the node out but keeps its place, so a later `write` puts it back there. */
export interface DetachOptions {
  readonly keep?: boolean;
}

export interface Writer<N> {
  write(node: N, pose: Pose): void;
  cut?(node: N): void;
  detach(node: N, options?: DetachOptions): void;
  flush?(): void;
  /** Frees every kept place, removes the writer's reader, forgets every node; a write after it throws. */
  dispose?(): void;
}

export type LaneMode = "replace" | "add";

export interface LaneOptions {
  readonly mode: LaneMode;
  readonly order?: number;
  readonly weight?: number | Signal;
}

export interface ReleaseOptions {
  readonly ms: number;
  readonly at?: number;
  /** The curve the lane goes along: progress in, 0 at 0 and 1 at 1; it may overshoot. Default evenly. */
  readonly ease?: (u: number) => number;
}

/** The clock time the removal starts; `at` means what it means for `run`. */
export interface RemoveOptions {
  readonly at?: number;
}

/** Removes at the clock's now with no exit, cutting short an exit that plays or a removal that waits. */
export interface RemoveNowOptions {
  readonly now: true;
}

/** The lane whose runs `element.stop` stops; default the main lane, as for `run`. */
export interface StopOptions {
  readonly lane?: string;
}

export interface RunOptions {
  readonly lane?: string;
  readonly at?: number;
  readonly time?: Signal;
  /** With reduced motion, `"still"` (default) shows a run's end at once; `"play"` plays it, for motion that says
   * something words do not. */
  readonly reduced?: "still" | "play";
}

export interface Run<P> {
  change(params: P): void;
  stop(): void;
}

export interface Signal {
  readonly current: number;
  /** Rate of change in units per second at now. */
  readonly speed: number;
}

export interface SetOptions {
  readonly jump?: boolean;
}

export interface Value extends Signal {
  set(n: number, options?: SetOptions): void;
}

/** A time the page can pause: the ms it has run, from 0 where it was made. A run on it moves only while it runs. */
export interface PausableTime extends Signal {
  readonly running: boolean;
  /** Stops the time at now, so every run on it holds; does nothing when it is paused. */
  pause(): void;
  /** Starts the time again at now, from what it read when it paused; does nothing when it runs. */
  resume(): void;
}

export interface PausableTimeOptions {
  /** Whether it runs from the start; default true. */
  readonly running?: boolean;
}

export interface SmoothOptions {
  readonly stiffness?: number;
  readonly damping?: number;
}

export interface Element<N> {
  readonly id: number;
  readonly node: N;
  lane(name: string, options: LaneOptions): void;
  release(name: string, options: ReleaseOptions): void;
  run<P>(move: Move<P>, params: P, options?: RunOptions): Run<P>;
  cut(): void;
  /** Stops every run on the lane as `run.stop()` does: each keeps the pose it reached, a waiting one never starts. */
  stop(options?: StopOptions): void;
  remove(options?: RemoveOptions | RemoveNowOptions): void;
  remove<P>(exit: Move<P>, params: P, options?: RemoveOptions): void;
  /** The pose the element has at the clock's now, or the last one drawn once it is gone; reading it changes none. */
  pose(): Pose;
  /** The runs the element holds at the clock's now, oldest first; reading it changes no pose. */
  runs(): readonly RunInfo[];
}

/** Where a held run is: before its `at`, moving, past its move's `null`, or stopped. */
export type RunStatus = "waiting" | "running" | "ended" | "stopped";

/** A run as `element.runs()` lists it. */
export interface RunInfo {
  readonly lane: string;
  /** The move function's name, or "anonymous". */
  readonly move: string;
  /** The clock time the run starts at. */
  readonly at: number;
  readonly state: RunStatus;
}

export interface EngineOptions<N> {
  readonly clock: Clock;
  readonly writer: Writer<N>;
}

/** A set of elements that others derive from while members join and leave. */
export interface Group<N> {
  readonly id: number;
  /** Takes `element` in from now on; does nothing when it is in. */
  join(element: Element<N>): void;
  /** Lets `element` out from now on; does nothing when it is not in. One that is removed leaves by itself. */
  leave(element: Element<N>): void;
}

/** What an element derives from: another element, or a group. */
export type DeriveInput<N> = Element<N> | Group<N>;

/** What a derive's function takes: for an element its pose, for a group its members' poses in the order they joined. */
export type PosesOf<I extends readonly unknown[]> = {
  [K in keyof I]: I[K] extends { readonly join: unknown } ? readonly Pose[] : Pose;
};

export interface Engine<N> {
  element(node: N, rest: Pose): Element<N>;
  /**
   * Makes an element whose pose in each tick is `fn` of `inputs`' poses in that same tick.
   * `fn` must return the same keys every time, as a move must.
   */
  derive<const I extends readonly DeriveInput<N>[]>(
    node: N,
    inputs: I,
    fn: (...poses: PosesOf<I>) => Pose,
  ): Element<N>;
  /**
   * Makes an element of each node, whose poses `fn` works out together, once a frame, in the order of `nodes`: for
   * what is laid out as one, such as the letters of a word. `fn` must return a pose for each node.
   */
  deriveAll<const I extends readonly DeriveInput<N>[]>(
    nodes: readonly N[],
    inputs: I,
    fn: (...poses: PosesOf<I>) => readonly Pose[],
  ): readonly Element<N>[];
  /** Makes an empty group, to `derive` from. */
  group(): Group<N>;
  value(initial: number): Value;
  smooth(source: Value, options?: SmoothOptions): Signal;
  draw(): void;
  /**
   * Calls `fn` with the signal's value after the writes and before the flush of each tick it changed in, and on the
   * first tick after `watch`. Returns a function that stops it.
   */
  watch(signal: Signal, fn: (value: number) => void): () => void;
  /**
   * Calls `listener("forward")` when `signal` goes from below `at` to `at` or above, `"back"` the other way;
   * never at creation. Returns a function that stops it.
   */
  cross(signal: Signal, at: number, listener: (direction: "forward" | "back") => void): () => void;
  /** The clock's time in ms as a signal; the same object on every call. Not a run's `time` or a lane's `weight`. */
  time(): Signal;
  /** Makes a time of its own that pauses and resumes: a run's `time` for motion that should hold for a while and go
   * on from there. Not a lane's `weight` or a smooth source. */
  pausableTime(options?: PausableTimeOptions): PausableTime;
  /** Whether reduced motion is on. */
  motionReduced(): boolean;
  /**
   * Turns reduced motion on or off for the whole page. On, a run the clock drives shows its end at once, one that
   * never ends holds where it was, and only `opacity` still changes over time. What the visitor drives plays on.
   */
  reduceMotion(on: boolean): void;
  onCall(listener: (call: Call<N>) => void): () => void;
  /**
   * Ends the engine for good, for a page that goes away: it asks for no frame and writes nothing more, and calls on it
   * do nothing. The nodes stay as they are, and the writer is yours to dispose after it.
   */
  dispose(): void;
}

/** A move with its params, handed to a caller that works for any params type. */
export type Bound = <R>(use: <P>(move: Move<P>, params: P) => R) => R;

export type Weight =
  | { readonly kind: "fixed"; readonly n: number }
  | { readonly kind: "value"; readonly value: number };

/** One engine call, stamped with the clock time it was made at. Elements, runs and values are ids. */
export type Call<N> =
  | {
      readonly kind: "element";
      readonly time: number;
      readonly element: number;
      readonly node: N;
      readonly rest: Pose;
    }
  | {
      readonly kind: "lane";
      readonly time: number;
      readonly element: number;
      readonly name: string;
      readonly mode: LaneMode;
      readonly order: number | undefined;
      readonly weight: Weight | undefined;
    }
  | {
      readonly kind: "release";
      readonly time: number;
      readonly element: number;
      readonly name: string;
      readonly ms: number;
      readonly at: number | undefined;
      readonly ease: ((u: number) => number) | undefined;
    }
  | {
      readonly kind: "run";
      readonly time: number;
      readonly element: number;
      readonly run: number;
      readonly lane: string;
      readonly at: number | undefined;
      readonly value: number | undefined;
      readonly reduced: RunOptions["reduced"];
      readonly bound: Bound;
    }
  | {
      readonly kind: "change";
      readonly time: number;
      readonly run: number;
      readonly params: unknown;
    }
  | { readonly kind: "stop"; readonly time: number; readonly run: number }
  | {
      readonly kind: "stopLane";
      readonly time: number;
      readonly element: number;
      readonly lane: string;
    }
  | {
      readonly kind: "cut";
      readonly time: number;
      readonly element: number;
    }
  | {
      readonly kind: "remove";
      readonly time: number;
      readonly element: number;
      readonly exit: Bound | undefined;
      readonly at: number | undefined;
      readonly now: boolean;
    }
  | {
      readonly kind: "value";
      readonly time: number;
      readonly value: number;
      readonly initial: number;
    }
  | {
      readonly kind: "smooth";
      readonly time: number;
      readonly value: number;
      readonly source: number;
      readonly stiffness: number;
      readonly damping: number;
    }
  | {
      readonly kind: "set";
      readonly time: number;
      readonly value: number;
      readonly n: number;
      readonly jump: boolean;
    }
  | {
      readonly kind: "pausableTime";
      readonly time: number;
      readonly value: number;
      readonly running: boolean;
    }
  | { readonly kind: "reduceMotion"; readonly time: number; readonly on: boolean }
  | { readonly kind: "group"; readonly time: number; readonly group: number }
  | {
      readonly kind: "join" | "leave";
      readonly time: number;
      readonly group: number;
      readonly element: number;
    }
  | { readonly kind: "pause"; readonly time: number; readonly value: number }
  | { readonly kind: "resume"; readonly time: number; readonly value: number };
