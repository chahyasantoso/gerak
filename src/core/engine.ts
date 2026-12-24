import { SPRING_DAMPING, SPRING_STIFFNESS } from "../moves/math/spring.ts";
import { envelopeAt, insertEvent, type FadeEvent } from "./envelope.ts";
import {
  compose,
  createLane,
  endValueRuns,
  forget,
  insertRun,
  lanesInOrder,
  leaps,
  learnStarted,
  moving,
  prune,
  reduceElement,
  runStatus,
  settle,
  takenOver,
  wake,
  withReaders,
  type ElementState,
  type LaneState,
  type LaneWeight,
  type MoveSegment,
  type RunState,
  type Step,
} from "./element.ts";
import type {
  Bound,
  Call,
  DeriveInput,
  Element,
  Engine,
  EngineOptions,
  Group,
  LaneOptions,
  Move,
  PausableTime,
  PausableTimeOptions,
  Pose,
  PosesOf,
  ReleaseOptions,
  RemoveNowOptions,
  RemoveOptions,
  Run,
  RunInfo,
  RunOptions,
  SetOptions,
  Signal,
  SmoothOptions,
  Start,
  StopOptions,
  Value,
  Weight,
  World,
} from "./types.ts";
import { derived, onNewPoses, posesOf, samePose, type InputPose } from "./derived.ts";
import { restsFrom } from "./rests.ts";
import { createStarts } from "./starts.ts";
import {
  createPausableState,
  createSmoothState,
  createValueState,
  sampling,
  settling,
  setRunning,
  setValue,
  speedAt,
  valueAt,
  type SetValueState,
  type ValueState,
} from "./value.ts";

const MAIN = "main";
/** How far below the horizon, in ms, a time may be from rounding and still read the horizon's pose. */
const ROUNDING = 1e-6;
const FULL: LaneWeight = { kind: "fixed", n: 1 };

type Watched = { readonly kind: "value"; readonly state: ValueState } | { readonly kind: "time" };

interface Watcher {
  readonly source: Watched;
  readonly fn: (value: number) => void;
  readonly stopOnError: boolean;
  passed: { readonly n: number } | undefined;
}

interface Crossing {
  readonly at: number;
  readonly order: number;
  readonly listener: (direction: "forward" | "back") => void;
}

function fireCrossings(
  entries: Set<Crossing>,
  prev: number,
  next: number,
  onError: (error: unknown) => void,
): void {
  if (entries.size === 0 || next === prev || Number.isNaN(prev) || Number.isNaN(next)) return;
  const direction: "forward" | "back" = next > prev ? "forward" : "back";
  const passed: Crossing[] = [];
  for (const entry of entries) {
    if (
      direction === "forward"
        ? prev < entry.at && next >= entry.at
        : prev >= entry.at && next < entry.at
    )
      passed.push(entry);
  }
  if (passed.length === 0) return;
  passed.sort((a, b) =>
    direction === "forward" ? a.at - b.at || a.order - b.order : b.at - a.at || a.order - b.order,
  );
  for (const entry of passed) {
    if (!entries.has(entry)) continue;
    try {
      entry.listener(direction);
    } catch (error) {
      entries.delete(entry);
      onError(error);
    }
  }
}

/** What `remove` takes: its options alone, or an exit move and its params first. */
type RemoveArgs<P> =
  | [options?: RemoveOptions | RemoveNowOptions | undefined]
  | [exit: Move<P>, params: P, options?: RemoveOptions | undefined];

function isExit<P>(
  args: RemoveArgs<P>,
): args is [exit: Move<P>, params: P, options?: RemoveOptions | undefined] {
  return typeof args[0] === "function";
}

/** A group's members, by their state, in the order they joined, and the elements derived from it. */
interface GroupState<N> {
  readonly members: Map<ElementState<N>, Element<N>>;
  readonly derived: Set<ElementState<N>>;
}

export function createEngine<N>(options: EngineOptions<N>): Engine<N> {
  const { clock, writer } = options;
  const elements = new Set<ElementState<N>>();
  const ownHandles = new WeakSet<Element<N>>();
  const ownGroups = new WeakSet<Group<N>>();
  const pendingCuts = new Set<ElementState<N>>();
  /** Elements with a segment that may not have learned yet, by the time it starts. */
  const starts = createStarts<ElementState<N>>();
  /** For each value, the elements that run on it or weight a lane by it, and the other way round. */
  const users = new WeakMap<ValueState, Set<ElementState<N>>>();
  const uses = new Map<ElementState<N>, Set<ValueState>>();
  const byId = new Map<number, ElementState<N>>();
  /** For each element, the elements derived from it. */
  const derivedFrom = new Map<ElementState<N>, Set<ElementState<N>>>();
  const groups = new Map<number, GroupState<N>>();
  const reading = new Set<number>();
  /** The last pose `world.poseOf` composed for each element, until a run, lane or value changes. */
  const read = new Map<ElementState<N>, { readonly time: number; readonly pose: Pose }>();
  let horizon = Number.NEGATIVE_INFINITY;
  const world: World = {
    poseOf: (element, asked) => {
      const state = byId.get(element.id);
      if (state === undefined)
        throw new RangeError(`gerak: element ${element.id} is not in this engine's page`);
      if (asked < horizon - ROUNDING)
        throw new RangeError(`gerak: ${asked} is older than the engine keeps (${horizon})`);
      if (state.asleep && state.written !== undefined) return { ...state.written };
      const time = Math.max(asked, horizon);
      const known = read.get(state);
      if (known !== undefined && known.time === time && !sampling()) return { ...known.pose };
      if (reading.has(element.id))
        throw new RangeError(`gerak: element ${element.id} follows itself through a loop`);
      reading.add(element.id);
      try {
        const pose = compose(state, time);
        if (!sampling()) read.set(state, { time, pose });
        return { ...pose };
      } finally {
        reading.delete(element.id);
      }
    },
  };
  /** The elements in `group` now. Every start before a call is learned before it, so no earlier members are asked for. */
  const membersOf = (group: { readonly id: number }): readonly Element<N>[] => {
    const state = groups.get(group.id);
    if (state === undefined)
      throw new RangeError(`gerak: group ${group.id} is not in this engine's page`);
    return [...state.members.values()];
  };
  const listeners = new Set<(call: Call<N>) => void>();
  const values = new WeakMap<Signal, ValueState>();
  let ids = 0;
  let seq = 0;
  let scheduled = false;
  let dirty = false;
  let disposed = false;
  let failed: RunState<N> | undefined;
  let reduced = false;
  /** The still segments and releases a draw has shown, once reduced motion has been on. */
  let drawnLeaps: WeakSet<object> | undefined;

  const guard =
    (run: RunState<N>, step: Step): Step =>
    (t, start) => {
      try {
        return step(t, start);
      } catch (error) {
        failed ??= run;
        throw error;
      }
    };

  /** The step a run on `time` takes: on a smoothed value, a move that returns null throws. */
  const stepOn = (time: ValueState | undefined, step: Step): Step => {
    if (time === undefined) return step;
    switch (time.kind) {
      case "set":
      case "pausable":
        return step;
      case "smooth":
        return (t, start) => {
          const pose = step(t, start);
          if (pose === null)
            throw new RangeError(
              "gerak: a move on a smoothed value must not return null; wrap it with scrub",
            );
          return pose;
        };
    }
  };

  const emit = (call: Call<N>): void => {
    for (const listener of listeners) listener(call);
  };

  const schedule = (): void => {
    if (scheduled || disposed) return;
    scheduled = true;
    clock.schedule(tick);
  };

  const watchers = new Set<Watcher>();
  const setCrossings = new WeakMap<SetValueState, Set<Crossing>>();
  const watchedCrossings = new WeakMap<
    Signal,
    { readonly entries: Set<Crossing>; readonly stop: () => void }
  >();
  let crossOrder = 0;
  const timeSignal: Signal = {
    get current() {
      return clock.now();
    },
    get speed() {
      return 1000;
    },
  };

  const stateOf = (value: Signal): ValueState => {
    if (value === timeSignal)
      throw new TypeError(
        "gerak: engine.time() cannot be a run's time, a lane's weight or a smooth source",
      );
    const state = values.get(value);
    if (state === undefined) throw new TypeError("gerak: this value was not made by this engine");
    return state;
  };

  const laneWeight = (weight: number | Signal): LaneWeight => {
    switch (typeof weight) {
      case "number":
        return { kind: "fixed", n: weight };
      case "object": {
        const value = stateOf(weight);
        if (value.kind === "pausable")
          throw new TypeError("gerak: a pausable time cannot be a lane's weight");
        return { kind: "value", value };
      }
    }
  };

  const weightCall = (weight: LaneWeight | undefined): Weight | undefined => {
    if (weight === undefined) return undefined;
    switch (weight.kind) {
      case "fixed":
        return weight;
      case "value":
        return { kind: "value", value: weight.value.id };
    }
  };

  const weightSettling = (weight: LaneWeight, now: number): boolean => {
    switch (weight.kind) {
      case "fixed":
        return false;
      case "value":
        return settling(weight.value, now);
    }
  };

  const removedBy = (element: ElementState<N>, now: number): boolean =>
    element.removeAt !== undefined && now >= element.removeAt;

  const active = (element: ElementState<N>, now: number): boolean => {
    if (element.written === undefined || element.removeAt !== undefined) return true;
    for (const lane of lanesInOrder(element)) {
      if (
        weightSettling(lane.weight, now) ||
        envelopeAt(lane.events, now, lane.epoch).fading ||
        lane.events.some((event) => event.at > now)
      )
        return true;
      for (const run of lane.runs) if (run.startAt > now || moving(element, run, now)) return true;
    }
    return false;
  };

  /** The elements and every element derived from them, transitively. */
  const withDerived = (from: readonly ElementState<N>[]): Set<ElementState<N>> => {
    const waiting = [...from];
    const seen = new Set<ElementState<N>>();
    for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
      if (seen.has(next)) continue;
      seen.add(next);
      waiting.push(...(derivedFrom.get(next) ?? []));
      for (const group of groups.values())
        if (group.members.has(next)) waiting.push(...group.derived);
    }
    return seen;
  };

  /** Cuts the element and every element derived from it at the next frame. */
  const markCut = (element: ElementState<N>): void => {
    for (const cut of withDerived([element])) pendingCuts.add(cut);
  };

  const detach = (element: ElementState<N>): void => {
    // A run that read it draws once more, so it reports what it lost.
    for (const reader of withReaders(element.readBy)) wake(reader);
    for (const reader of element.readBy) reader.reads.delete(element);
    for (const read of element.reads) read.readBy.delete(element);
    elements.delete(element);
    starts.forget(element);
    for (const used of uses.get(element) ?? []) users.get(used)?.delete(element);
    uses.delete(element);
    derivedFrom.delete(element);
    for (const dependents of derivedFrom.values()) dependents.delete(element);
    for (const group of groups.values()) {
      group.members.delete(element);
      group.derived.delete(element);
    }
    byId.delete(element.id);
    read.delete(element);
    writer.detach(element.node);
    dirty = true;
  };

  const use = (element: ElementState<N>, value: ValueState): void => {
    const using = users.get(value) ?? new Set<ElementState<N>>();
    using.add(element);
    users.set(value, using);
    const used = uses.get(element) ?? new Set<ValueState>();
    used.add(value);
    uses.set(element, used);
  };

  /** Fixes what every started segment learned, before a call at now changes them. */
  const settleBefore = (): number => {
    const now = clock.now();
    for (let next = starts.first(); next !== undefined && next.at <= now; next = starts.first()) {
      if (elements.has(next.item)) learnStarted(next.item, now);
      starts.shift();
    }
    read.clear();
    return now;
  };

  /** After a call at now that changed `changed`: they and all that read them wake, and forget and relearn what
   * started at or after it. */
  const relearn = (now: number, changed: Iterable<ElementState<N>> = elements): void => {
    read.clear();
    const woken = withReaders(changed);
    for (const element of woken) {
      wake(element);
      forget(element, now);
    }
    for (const element of woken) learnStarted(element, now);
  };

  /** The run the last throw was blamed on, clearing the mark. */
  const takeFailed = (): RunState<N> | undefined => {
    const run = failed;
    failed = undefined;
    return run;
  };

  /** Runs `work`; when a move throws, drops its run, relearns every element and runs `work` again. */
  const recover = <T>(now: number, work: () => T, onError: (error: unknown) => void): T => {
    while (true) {
      failed = undefined;
      try {
        return work();
      } catch (error) {
        let bad = takeFailed();
        // A dropped run never runs again, so its mark here would only repeat the same throw.
        if (bad === undefined || bad.dropped) throw error;
        onError(error);
        while (bad !== undefined) {
          drop(bad);
          read.clear();
          try {
            relearn(now);
            break;
          } catch (next) {
            bad = takeFailed();
            if (bad === undefined || bad.dropped) throw next;
          }
        }
      }
    }
  };

  /** Makes a call's change at now, which returns the elements it changed. A move that throws on the way loses its
   * run, and the first such error is thrown once the change is made. */
  const changing = (now: number, change: () => Iterable<ElementState<N>>): void => {
    let caught: { readonly error: unknown } | undefined;
    const onError = (error: unknown): void => {
      caught ??= { error };
    };
    recover(now, settleBefore, onError);
    const changed = recover(now, change, onError);
    recover(now, () => relearn(now, changed), onError);
    schedule();
    if (caught !== undefined) throw caught.error;
  };

  const watchedAt = (source: Watched, now: number): number => {
    switch (source.kind) {
      case "value":
        return valueAt(source.state, now);
      case "time":
        return now;
    }
  };

  const watchedMoving = (source: Watched, now: number): boolean => {
    switch (source.kind) {
      case "value":
        return settling(source.state, now);
      case "time":
        return true;
    }
  };

  /** Calls each watcher whose value changed since it last passed one; a throwing watcher is stopped. */
  const runWatchers = (now: number, onError: (error: unknown) => void): boolean => {
    let fired = false;
    for (const watcher of [...watchers]) {
      if (!watchers.has(watcher)) continue;
      const n = watchedAt(watcher.source, now);
      const last = watcher.passed;
      if (last !== undefined && (last.n === n || (Number.isNaN(last.n) && Number.isNaN(n))))
        continue;
      watcher.passed = { n };
      fired = true;
      try {
        watcher.fn(n);
      } catch (error) {
        if (watcher.stopOnError) watchers.delete(watcher);
        onError(error);
      }
    }
    return fired;
  };

  const addWatcher = (
    source: Watched,
    fn: (value: number) => void,
    stopOnError: boolean,
  ): (() => void) => {
    const watcher: Watcher = { source, fn, stopOnError, passed: undefined };
    watchers.add(watcher);
    schedule();
    return () => {
      watchers.delete(watcher);
    };
  };

  const watch = (signal: Signal, fn: (value: number) => void): (() => void) => {
    const source: Watched =
      signal === timeSignal ? { kind: "time" } : { kind: "value", state: stateOf(signal) };
    return addWatcher(source, fn, true);
  };

  const crossWatched = (
    signal: Signal,
    source: Watched,
    initial: number,
    entry: Crossing,
  ): (() => void) => {
    let group = watchedCrossings.get(signal);
    if (group === undefined) {
      const entries = new Set<Crossing>();
      let prev = initial;
      const stop = addWatcher(
        source,
        (n) => {
          const before = prev;
          prev = n;
          let caught: { readonly error: unknown } | undefined;
          fireCrossings(entries, before, n, (error) => {
            caught ??= { error };
          });
          if (entries.size === 0 && watchedCrossings.get(signal) === group) {
            watchedCrossings.delete(signal);
            stop();
          }
          if (caught !== undefined) throw caught.error;
        },
        false,
      );
      group = { entries, stop };
      watchedCrossings.set(signal, group);
    }
    group.entries.add(entry);
    const activeGroup = group;
    return () => {
      activeGroup.entries.delete(entry);
      if (activeGroup.entries.size === 0 && watchedCrossings.get(signal) === activeGroup) {
        watchedCrossings.delete(signal);
        activeGroup.stop();
      }
    };
  };

  const cross = (
    signal: Signal,
    at: number,
    listener: (direction: "forward" | "back") => void,
  ): (() => void) => {
    const entry: Crossing = { at, order: crossOrder++, listener };
    if (signal === timeSignal) return crossWatched(signal, { kind: "time" }, clock.now(), entry);
    const state = stateOf(signal);
    switch (state.kind) {
      case "set": {
        let entries = setCrossings.get(state);
        if (entries === undefined) {
          entries = new Set<Crossing>();
          setCrossings.set(state, entries);
        }
        entries.add(entry);
        const activeEntries = entries;
        return () => {
          activeEntries.delete(entry);
        };
      }
      case "smooth":
      case "pausable":
        return crossWatched(signal, { kind: "value", state }, valueAt(state, clock.now()), entry);
    }
  };

  /** The element's pose at now: the one a reader already asked for this frame, or a new one, kept
   * for the elements derived from it. */
  const drawnPose = (element: ElementState<N>, now: number): Pose => {
    const known = read.get(element);
    if (known !== undefined && known.time === now) return known.pose;
    const pose = compose(element, now);
    if (derivedFrom.has(element)) read.set(element, { time: now, pose });
    return pose;
  };

  /** The elements that a still run or release moves in one go in this draw, and those that may read one. */
  const leaping = (now: number): ReadonlySet<ElementState<N>> => {
    const drawn = drawnLeaps;
    if (drawn === undefined) return new Set();
    return withReaders([...elements].filter((element) => leaps(element, now, drawn)));
  };

  function draw(): void {
    if (disposed) return;
    failed = undefined;
    read.clear();
    const now = clock.now();
    let again = false;
    let caught: { readonly error: unknown } | undefined;
    // A drop can change elements already written this tick, so the next tick draws them again.
    const onError = (error: unknown): void => {
      caught ??= { error };
      again = true;
    };
    const onWatchError = (error: unknown): void => {
      caught ??= { error };
    };
    const leapt = leaping(now);
    const leaving: ElementState<N>[] = [];
    const awake = [...elements].filter((element) => !element.asleep || pendingCuts.has(element));
    for (const element of awake) {
      if (removedBy(element, now) && element.exit.runs.length === 0) {
        leaving.push(element);
        continue;
      }
      const pose = recover(now, () => drawnPose(element, now), onError);
      const changed = element.written === undefined || !samePose(pose, element.written);
      const cut = pendingCuts.has(element) || (changed && leapt.has(element));
      if (changed || cut) {
        if (cut) writer.cut?.(element.node);
        writer.write(element.node, pose);
        element.written = pose;
        dirty = true;
      }
      const exitMoving = (): boolean => {
        const exit = element.exit.runs[0];
        return exit !== undefined && moving(element, exit, now);
      };
      if (removedBy(element, now) && !recover(now, exitMoving, onError)) {
        leaving.push(element);
        continue;
      }
      const moves = recover(now, () => active(element, now), onError);
      if (moves) again = true;
      settle(element, now, moves);
    }
    for (const element of leaving) {
      if (element.readBy.size > 0) again = true;
      detach(element);
    }
    for (const element of awake)
      if (elements.has(element)) recover(now, () => prune(element, now - 1), onError);
    horizon = now - 1;
    if (runWatchers(now, onWatchError)) dirty = true;
    for (const watcher of watchers) if (watchedMoving(watcher.source, now)) again = true;
    if (dirty) {
      dirty = false;
      writer.flush?.();
    }
    pendingCuts.clear();
    if (again) schedule();
    if (caught !== undefined) throw caught.error;
  }

  function tick(): void {
    scheduled = false;
    draw();
  }

  const declare = (
    element: ElementState<N>,
    name: string,
    mode: LaneOptions["mode"],
    order: number | undefined,
    weight: LaneWeight | undefined,
  ): LaneState<N> => {
    element.ordered = undefined;
    const existing = element.lanes.find((candidate) => candidate.name === name);
    if (existing !== undefined) {
      existing.mode = mode;
      existing.order = order ?? existing.order;
      existing.weight = weight ?? existing.weight;
      return existing;
    }
    const highest = Math.max(...element.lanes.map((candidate) => candidate.order));
    const created = createLane<N>(
      name,
      mode,
      order ?? highest + 1,
      element.lanes.length,
      weight ?? FULL,
    );
    element.lanes.push(created);
    return created;
  };

  const element = (node: N, rest: Pose): Element<N> => {
    const id = ids++;
    const state: ElementState<N> = {
      id,
      node,
      rest: { ...rest },
      lanes: [createLane<N>(MAIN, "replace", 0, 0, FULL)],
      exit: createLane<N>("", "replace", Number.POSITIVE_INFINITY, -1, FULL),
      ordered: undefined,
      removeAt: undefined,
      written: undefined,
      reads: new Set(),
      readBy: new Set(),
      restedAt: undefined,
      asleep: false,
    };
    elements.add(state);
    byId.set(id, state);
    const live = (): boolean => elements.has(state) && !removedBy(state, clock.now());
    /** What the moves of `run` may read, noting on the run that they did. */
    const worldOf = (run: RunState<N>): World => ({
      poseOf: (other, time) => {
        const lead = byId.get(other.id);
        if (lead !== undefined && lead !== state) {
          state.reads.add(lead);
          lead.readBy.add(state);
        }
        run.reads = true;
        return world.poseOf(other, time);
      },
      membersOf: (group) => {
        run.reads = true;
        return membersOf(group);
      },
      get reduced() {
        return reduced && !run.plays;
      },
    });

    const moveSegment = (
      from: number,
      step: Step,
      run: RunState<N>,
      rests: number | undefined,
    ): MoveSegment => ({
      kind: "move",
      from,
      step: guard(run, stepOn(run.time, step)),
      restsFrom: rests,
      learned: undefined,
      still: reduced && !run.plays ? from : undefined,
      waited: 0,
    });

    const begin = (
      lane: LaneState<N>,
      runId: number,
      stepIn: (own: World) => Step,
      startAt: number,
      time: ValueState | undefined,
      moveName: string,
      rests?: number,
      whenReduced?: RunOptions["reduced"],
    ): RunState<N> => {
      const run: RunState<N> = {
        id: runId,
        seq: seq++,
        lane,
        move: moveName === "" ? "anonymous" : moveName,
        startAt,
        time,
        segments: [],
        claimed: new Set(),
        dropped: false,
        plays: whenReduced === "play" || (time !== undefined && time.kind !== "pausable"),
        reads: false,
      };
      run.segments.push(moveSegment(startAt, stepIn(worldOf(run)), run, rests));
      insertRun(lane, run);
      insertEvent(lane.events, { kind: "start", at: startAt, seq: run.seq });
      starts.push(startAt, state);
      return run;
    };

    /** Stops `run` at now: a waiting run is dropped, a running one keeps the pose it reached.
     * Returns whether anything changed, so the caller knows to relearn. */
    const halt = (run: RunState<N>, now: number): boolean => {
      if (run.dropped) return false;
      if (now < run.startAt) {
        drop(run);
        return true;
      }
      if (takenOver(state, run, now)) return false;
      run.segments.push({ kind: "stop", from: now, frozen: undefined });
      starts.push(now, state);
      return true;
    };

    emit({ kind: "element", time: clock.now(), element: id, node, rest: { ...rest } });
    state.written = { ...state.rest };
    writer.write(node, state.written);
    dirty = true;
    schedule();

    const handle: Element<N> = {
      id,
      node,
      lane: (name: string, lane: LaneOptions): void => {
        failed = undefined;
        const weight = lane.weight === undefined ? undefined : laneWeight(lane.weight);
        emit({
          kind: "lane",
          time: clock.now(),
          element: id,
          name,
          mode: lane.mode,
          order: lane.order,
          weight: weightCall(weight),
        });
        if (!live()) return;
        const now = settleBefore();
        declare(state, name, lane.mode, lane.order, weight);
        if (weight?.kind === "value") use(state, weight.value);
        relearn(now, [state]);
        schedule();
      },
      release: (name: string, release: ReleaseOptions): void => {
        failed = undefined;
        emit({
          kind: "release",
          time: clock.now(),
          element: id,
          name,
          ms: release.ms,
          at: release.at,
          ease: release.ease,
        });
        const lane = state.lanes.find((candidate) => candidate.name === name);
        if (!live() || lane === undefined) return;
        const now = settleBefore();
        const at = Math.max(release.at ?? now, now);
        insertEvent(lane.events, {
          kind: "release",
          at,
          ms: release.ms,
          ease: release.ease,
          still: reduced,
          seq: seq++,
        });
        relearn(now, [state]);
        schedule();
      },
      run: <P>(move: Move<P>, params: P, runOptions: RunOptions = {}): Run<P> => {
        failed = undefined;
        const time = runOptions.time === undefined ? undefined : stateOf(runOptions.time);
        const runId = ids++;
        const laneName = runOptions.lane ?? MAIN;
        const bound: Bound = (use) => use(move, params);
        emit({
          kind: "run",
          time: clock.now(),
          element: id,
          run: runId,
          lane: laneName,
          at: runOptions.at,
          value: time?.id,
          reduced: runOptions.reduced,
          bound,
        });
        let runState: RunState<N> | undefined;
        if (live()) {
          const now = settleBefore();
          const lane =
            state.lanes.find((candidate) => candidate.name === laneName) ??
            declare(state, laneName, "add", undefined, undefined);
          const startAt = Math.max(runOptions.at ?? now, now);
          const made = begin(
            lane,
            runId,
            (own) => (t, start) => move(t, start, params, own),
            startAt,
            time,
            move.name,
            restsFrom(move, params),
            runOptions.reduced,
          );
          if (time !== undefined) use(state, time);
          try {
            relearn(now, [state]);
          } catch (error) {
            drop(made);
            relearn(now, [state]);
            throw error;
          }
          schedule();
          runState = made;
        }
        return {
          change: (next: P): void => {
            failed = undefined;
            emit({ kind: "change", time: clock.now(), run: runId, params: next });
            if (runState === undefined || runState.dropped || !live()) return;
            const now = settleBefore();
            const saved = [...runState.segments];
            const rests = restsFrom(move, next);
            const own = worldOf(runState);
            const step: Step = (t, start) => move(t, start, next, own);
            if (now < runState.startAt) {
              runState.segments = [moveSegment(runState.startAt, step, runState, rests)];
              starts.push(runState.startAt, state);
            } else if (takenOver(state, runState, now)) return;
            else {
              runState.segments.push(moveSegment(now, step, runState, rests));
              starts.push(now, state);
            }
            try {
              relearn(now, [state]);
            } catch (error) {
              runState.segments = saved;
              relearn(now, [state]);
              throw error;
            }
            schedule();
          },
          stop: (): void => {
            failed = undefined;
            emit({ kind: "stop", time: clock.now(), run: runId });
            if (runState === undefined || runState.dropped || !live()) return;
            const now = settleBefore();
            if (!halt(runState, now)) return;
            relearn(now, [state]);
            schedule();
          },
        };
      },
      stop: (stopOptions: StopOptions = {}): void => {
        failed = undefined;
        const laneName = stopOptions.lane ?? MAIN;
        emit({ kind: "stopLane", time: clock.now(), element: id, lane: laneName });
        const lane = state.lanes.find((candidate) => candidate.name === laneName);
        if (!live() || lane === undefined) return;
        const now = settleBefore();
        let changed = false;
        for (const run of [...lane.runs]) if (halt(run, now)) changed = true;
        if (!changed) return;
        relearn(now, [state]);
        schedule();
      },
      cut: (): void => {
        emit({ kind: "cut", time: clock.now(), element: id });
        if (!live()) return;
        markCut(state);
        schedule();
      },
      pose: (): Pose =>
        elements.has(state)
          ? world.poseOf(state, clock.now())
          : { ...(state.written ?? state.rest) },
      runs: (): readonly RunInfo[] => {
        if (!elements.has(state)) return [];
        const now = clock.now();
        return lanesInOrder(state)
          .flatMap((lane) => lane.runs)
          .filter((run) => !run.dropped)
          .sort((a, b) => a.seq - b.seq)
          .map((run) => ({
            lane: run.lane.name,
            move: run.move,
            at: run.startAt,
            state: runStatus(state, run, now),
          }));
      },
      remove: <P>(...args: RemoveArgs<P>): void => {
        failed = undefined;
        const exit = isExit(args) ? args : undefined;
        const removeOptions = isExit(args) ? args[2] : args[0];
        const bound: Bound | undefined = exit && ((use) => use(exit[0], exit[1]));
        const stepIn =
          exit &&
          ((own: World): Step =>
            (t, start) =>
              exit[0](t, start, exit[1], own));
        const exitName = exit?.[0].name ?? "";
        const atOption =
          removeOptions !== undefined && "at" in removeOptions ? removeOptions.at : undefined;
        const removeNow =
          removeOptions !== undefined && "now" in removeOptions && removeOptions.now === true;
        if (removeNow && (bound !== undefined || atOption !== undefined))
          throw new RangeError("gerak: remove with now takes no exit and no at");
        emit({
          kind: "remove",
          time: clock.now(),
          element: id,
          exit: bound,
          at: atOption,
          now: removeNow,
        });
        if (removeNow) {
          if (!elements.has(state)) return;
          const now = settleBefore();
          if (state.removeAt !== undefined && state.removeAt <= now && state.exit.runs.length === 0)
            return;
          for (const exitRun of [...state.exit.runs]) drop(exitRun);
          state.removeAt = now;
          relearn(now, [state]);
          schedule();
          return;
        }
        if (!live() || state.removeAt !== undefined) return;
        const now = settleBefore();
        const at = Math.max(atOption ?? now, now);
        const exitRun =
          stepIn === undefined
            ? undefined
            : begin(state.exit, ids++, stepIn, at, undefined, exitName);
        state.removeAt = at;
        try {
          relearn(now, [state]);
        } catch (error) {
          if (exitRun !== undefined) drop(exitRun);
          state.removeAt = undefined;
          relearn(now, [state]);
          throw error;
        }
        schedule();
      },
    };
    ownHandles.add(handle);
    return handle;
  };

  const checkInputs = (inputs: readonly DeriveInput<N>[]): void => {
    if (inputs.length === 0)
      throw new RangeError("gerak: derive requires at least one input element");
    for (const input of inputs) {
      const own = "join" in input ? ownGroups.has(input) : ownHandles.has(input);
      if (!own)
        throw new RangeError(`gerak: derive input ${input.id} is not an element of this engine`);
    }
  };

  /** An element whose pose is `fn` of the inputs' poses. */
  const deriveOne = (
    node: N,
    inputs: readonly DeriveInput<N>[],
    fn: (...poses: InputPose[]) => Pose,
  ): Element<N> => {
    const now = clock.now();
    const rest = fn(...posesOf(inputs, (input) => world.poseOf(input, now), membersOf));
    const handle = element(node, rest);
    handle.run(derived, { inputs: [...inputs], fn });
    const state = byId.get(handle.id);
    if (state === undefined) return handle;
    for (const input of inputs) {
      if ("join" in input) {
        groups.get(input.id)?.derived.add(state);
        continue;
      }
      const inputState = byId.get(input.id);
      if (inputState === undefined) continue;
      const dependents = derivedFrom.get(inputState) ?? new Set<ElementState<N>>();
      dependents.add(state);
      derivedFrom.set(inputState, dependents);
    }
    return handle;
  };

  function derive<const I extends readonly DeriveInput<N>[]>(
    node: N,
    inputs: I,
    fn: (...poses: PosesOf<I>) => Pose,
  ): Element<N>;
  function derive(
    node: N,
    inputs: readonly DeriveInput<N>[],
    fn: (...poses: InputPose[]) => Pose,
  ): Element<N> {
    checkInputs(inputs);
    return deriveOne(node, inputs, onNewPoses(fn));
  }

  function deriveAll<const I extends readonly DeriveInput<N>[]>(
    nodes: readonly N[],
    inputs: I,
    fn: (...poses: PosesOf<I>) => readonly Pose[],
  ): readonly Element<N>[];
  function deriveAll(
    nodes: readonly N[],
    inputs: readonly DeriveInput<N>[],
    fn: (...poses: InputPose[]) => readonly Pose[],
  ): readonly Element<N>[] {
    checkInputs(inputs);
    const all = onNewPoses(fn);
    return nodes.map((node, i) =>
      deriveOne(node, inputs, (...poses) => {
        const made = all(...poses);
        const pose = made[i];
        if (pose === undefined || made.length !== nodes.length)
          throw new RangeError(
            `gerak: deriveAll must return a pose for each of its ${nodes.length} nodes, got ${made.length}`,
          );
        return pose;
      }),
    );
  }

  const group = (): Group<N> => {
    const state: GroupState<N> = { members: new Map(), derived: new Set() };
    const id = ids++;
    const change = (kind: "join" | "leave", handle: Element<N>): void => {
      if (!ownHandles.has(handle))
        throw new RangeError(`gerak: ${handle.id} is not an element of this engine`);
      failed = undefined;
      const now = clock.now();
      emit({ kind, time: now, group: id, element: handle.id });
      const member = byId.get(handle.id);
      if (member === undefined || state.members.has(member) === (kind === "join")) return;
      changing(now, () => {
        if (kind === "join") state.members.set(member, handle);
        else state.members.delete(member);
        return state.derived;
      });
    };
    const handle: Group<N> = {
      id,
      join: (member) => {
        change("join", member);
      },
      leave: (member) => {
        change("leave", member);
      },
    };
    groups.set(id, state);
    ownGroups.add(handle);
    emit({ kind: "group", time: clock.now(), group: id });
    return handle;
  };

  const value = (initial: number): Value => {
    const state = createValueState(ids++, initial);
    const handle: Value = {
      get current() {
        return valueAt(state, clock.now());
      },
      get speed() {
        return speedAt(state, clock.now());
      },
      set: (n: number, setOptions?: SetOptions): void => {
        failed = undefined;
        const jump = setOptions?.jump === true;
        const now = clock.now();
        if (disposed) return;
        emit({ kind: "set", time: now, value: state.id, n, jump });
        let caught: { readonly error: unknown } | undefined;
        const onError = (error: unknown): void => {
          caught ??= { error };
        };
        recover(now, settleBefore, onError);
        const previous = valueAt(state, now);
        setValue(state, now, n, now - 200, jump, jump || reduced);
        read.clear();
        const using = users.get(state) ?? new Set<ElementState<N>>();
        if (jump) {
          for (const element of using) markCut(element);
          for (const child of state.smoothed)
            for (const element of users.get(child) ?? []) markCut(element);
        }
        recover(
          now,
          () => {
            for (const element of using) endValueRuns(element, state, now, previous);
          },
          onError,
        );
        const changed = new Set(using);
        for (const child of state.smoothed)
          for (const element of users.get(child) ?? []) changed.add(element);
        recover(now, () => relearn(now, changed), onError);
        schedule();
        const entries = setCrossings.get(state);
        if (entries !== undefined) fireCrossings(entries, previous, n, onError);
        if (caught !== undefined) throw caught.error;
      },
    };
    values.set(handle, state);
    emit({ kind: "value", time: clock.now(), value: state.id, initial });
    return handle;
  };

  const smooth = (source: Value, smoothOptions: SmoothOptions = {}): Signal => {
    const sourceState = stateOf(source);
    if (sourceState.kind !== "set")
      throw new TypeError("gerak: smooth source must be a value, not a smoothed value or a time");
    const stiffness = smoothOptions.stiffness ?? SPRING_STIFFNESS;
    const damping = smoothOptions.damping ?? SPRING_DAMPING;
    if (
      !Number.isFinite(stiffness) ||
      !(stiffness > 0) ||
      !Number.isFinite(damping) ||
      !(damping > 0)
    )
      throw new RangeError("gerak: smooth stiffness and damping must be finite and above 0");
    const now = clock.now();
    const state = createSmoothState(ids++, sourceState, now, { stiffness, damping });
    const handle: Signal = {
      get current() {
        return valueAt(state, clock.now());
      },
      get speed() {
        return speedAt(state, clock.now());
      },
    };
    values.set(handle, state);
    emit({
      kind: "smooth",
      time: now,
      value: state.id,
      source: sourceState.id,
      stiffness,
      damping,
    });
    return handle;
  };

  const pausableTime = (pausableOptions: PausableTimeOptions = {}): PausableTime => {
    const running = pausableOptions.running ?? true;
    const made = clock.now();
    const state = createPausableState(ids++, made, running);
    const turn = (on: boolean): void => {
      failed = undefined;
      const now = clock.now();
      if (settling(state, now) === on) return;
      emit({ kind: on ? "resume" : "pause", time: now, value: state.id });
      changing(now, () => {
        setRunning(state, now, on, now - 200);
        return users.get(state) ?? [];
      });
    };
    const handle: PausableTime = {
      get current() {
        return valueAt(state, clock.now());
      },
      get speed() {
        return speedAt(state, clock.now());
      },
      get running() {
        return settling(state, clock.now());
      },
      pause: () => turn(false),
      resume: () => turn(true),
    };
    values.set(handle, state);
    emit({ kind: "pausableTime", time: made, value: state.id, running });
    return handle;
  };

  const reduceMotion = (on: boolean): void => {
    if (on === reduced) return;
    failed = undefined;
    const now = clock.now();
    emit({ kind: "reduceMotion", time: now, on });
    changing(now, () => {
      reduced = on;
      drawnLeaps ??= new WeakSet();
      for (const element of elements) reduceElement(element, on, now);
      return elements;
    });
  };

  const dispose = (): void => {
    disposed = true;
    for (const element of elements) byId.delete(element.id);
    elements.clear();
    groups.clear();
    watchers.clear();
    listeners.clear();
  };

  return {
    motionReduced: () => reduced,
    reduceMotion,
    element,
    derive,
    deriveAll,
    group,
    dispose,
    value,
    smooth,
    draw,
    watch,
    cross,
    time: () => timeSignal,
    pausableTime,
    onCall: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function drop<N>(run: RunState<N>): void {
  run.dropped = true;
  const lane = run.lane;
  const at = lane.runs.indexOf(run);
  if (at >= 0) lane.runs.splice(at, 1);
  lane.events = lane.events.filter((event) => !startedBy(event, run));
}

function startedBy<N>(event: FadeEvent, run: RunState<N>): boolean {
  switch (event.kind) {
    case "release":
      return false;
    case "start":
      return event.seq === run.seq;
  }
}
