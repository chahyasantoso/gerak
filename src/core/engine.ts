import { envelopeAt, insertEvent, type FadeEvent } from "./envelope.ts";
import {
  compose,
  createLane,
  endValueRuns,
  forget,
  insertRun,
  lanesInOrder,
  learnStarted,
  moving,
  prune,
  takenOver,
  type ElementState,
  type LaneState,
  type LaneWeight,
  type RunState,
  type Step,
} from "./element.ts";
import type {
  Bound,
  Call,
  Element,
  Engine,
  EngineOptions,
  LaneOptions,
  Move,
  Pose,
  ReleaseOptions,
  Run,
  RunOptions,
  Value,
  Weight,
  World,
} from "./types.ts";
import { createValueState, setValue, speedAt, valueAt, type ValueState } from "./value.ts";

const MAIN = "main";
const FULL: LaneWeight = { kind: "fixed", n: 1 };

function samePose(a: Pose, b: Pose): boolean {
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) return false;
  return names.every((name) => a[name] === b[name]);
}

export function createEngine<N>(options: EngineOptions<N>): Engine<N> {
  const { clock, writer } = options;
  const elements: ElementState<N>[] = [];
  const byId = new Map<number, ElementState<N>>();
  const reading = new Set<number>();
  let horizon = Number.NEGATIVE_INFINITY;
  const world: World = {
    poseOf: (element, time) => {
      const state = byId.get(element.id);
      if (state === undefined)
        throw new RangeError(`gerak: element ${element.id} is not in this engine's page`);
      if (time < horizon)
        throw new RangeError(`gerak: ${time} is older than the engine keeps (${horizon})`);
      if (reading.has(element.id))
        throw new RangeError(`gerak: element ${element.id} follows itself through a loop`);
      reading.add(element.id);
      try {
        return compose(state, time);
      } finally {
        reading.delete(element.id);
      }
    },
  };
  const listeners = new Set<(call: Call<N>) => void>();
  const values = new WeakMap<Value, ValueState>();
  let ids = 0;
  let seq = 0;
  let scheduled = false;
  let dirty = false;
  let failed: RunState<N> | undefined;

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

  const emit = (call: Call<N>): void => {
    for (const listener of listeners) listener(call);
  };

  const schedule = (): void => {
    if (scheduled) return;
    scheduled = true;
    clock.schedule(tick);
  };

  const stateOf = (value: Value): ValueState => {
    const state = values.get(value);
    if (state === undefined) throw new TypeError("gerak: this value was not made by this engine");
    return state;
  };

  const laneWeight = (weight: number | Value): LaneWeight => {
    switch (typeof weight) {
      case "number":
        return { kind: "fixed", n: weight };
      case "object":
        return { kind: "value", value: stateOf(weight) };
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

  const active = (element: ElementState<N>, now: number): boolean => {
    if (element.written === undefined || element.removing) return true;
    for (const lane of lanesInOrder(element)) {
      if (
        envelopeAt(lane.events, now, lane.epoch).fading ||
        lane.events.some((event) => event.at > now)
      )
        return true;
      for (const run of lane.runs) if (run.startAt > now || moving(element, run, now)) return true;
    }
    return false;
  };

  const detach = (element: ElementState<N>): void => {
    const at = elements.indexOf(element);
    if (at >= 0) elements.splice(at, 1);
    byId.delete(element.id);
    writer.detach(element.node);
    dirty = true;
  };

  /** Fixes what every element's started segments learned, before a call at now changes them. */
  const settleBefore = (): number => {
    const now = clock.now();
    for (const element of elements) learnStarted(element, now);
    return now;
  };

  /** After a call at now: every element forgets and relearns what started at or after it. */
  const relearn = (now: number): void => {
    for (const element of elements) forget(element, now);
    for (const element of elements) learnStarted(element, now);
  };

  /** The run the last throw was blamed on, clearing the mark. */
  const takeFailed = (): RunState<N> | undefined => {
    const run = failed;
    failed = undefined;
    return run;
  };

  const recover = <T>(
    now: number,
    work: () => T,
    onError: (error: unknown) => void,
    relearnAfterDrop: boolean,
  ): T => {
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
          if (!relearnAfterDrop) break;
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

  function draw(): void {
    failed = undefined;
    const now = clock.now();
    let again = false;
    let caught: { readonly error: unknown } | undefined;
    // A drop can change elements already written this tick, so the next tick draws them again.
    const onError = (error: unknown): void => {
      caught ??= { error };
      again = true;
    };
    const leaving: ElementState<N>[] = [];
    for (const element of [...elements]) {
      if (element.removing && element.exit.runs.length === 0) {
        leaving.push(element);
        continue;
      }
      const pose = recover(now, () => compose(element, now), onError, true);
      if (element.written === undefined || !samePose(pose, element.written)) {
        writer.write(element.node, pose);
        element.written = pose;
        dirty = true;
      }
      const exitMoving = (): boolean => {
        const exit = element.exit.runs[0];
        return exit !== undefined && moving(element, exit, now);
      };
      if (element.removing && !recover(now, exitMoving, onError, true)) {
        leaving.push(element);
        continue;
      }
      if (recover(now, () => active(element, now), onError, true)) again = true;
    }
    for (const element of leaving) detach(element);
    for (const element of elements) recover(now, () => prune(element, now - 1), onError, true);
    horizon = now - 1;
    if (dirty) {
      dirty = false;
      writer.flush?.();
    }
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
      removing: false,
      written: undefined,
    };
    elements.push(state);
    byId.set(id, state);
    const live = (): boolean => elements.includes(state) && !state.removing;

    const begin = (
      lane: LaneState<N>,
      runId: number,
      step: Step,
      startAt: number,
      time: ValueState | undefined,
    ): RunState<N> => {
      const run: RunState<N> = {
        id: runId,
        seq: seq++,
        lane,
        startAt,
        time,
        segments: [],
        claimed: new Set(),
        dropped: false,
      };
      run.segments.push({
        kind: "move",
        from: startAt,
        step: guard(run, step),
        learned: undefined,
      });
      insertRun(lane, run);
      insertEvent(lane.events, { kind: "start", at: startAt, seq: run.seq });
      return run;
    };

    emit({ kind: "element", time: clock.now(), element: id, node, rest: { ...rest } });
    state.written = { ...state.rest };
    writer.write(node, state.written);
    dirty = true;
    schedule();

    return {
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
        relearn(now);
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
        });
        const lane = state.lanes.find((candidate) => candidate.name === name);
        if (!live() || lane === undefined) return;
        const now = settleBefore();
        const at = Math.max(release.at ?? now, now);
        insertEvent(lane.events, { kind: "release", at, ms: release.ms, seq: seq++ });
        relearn(now);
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
            (t, start) => move(t, start, params, world),
            startAt,
            time,
          );
          try {
            relearn(now);
          } catch (error) {
            drop(made);
            relearn(now);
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
            const step: Step = guard(runState, (t, start) => move(t, start, next, world));
            if (now < runState.startAt)
              runState.segments = [
                { kind: "move", from: runState.startAt, step, learned: undefined },
              ];
            else if (takenOver(state, runState, now)) return;
            else runState.segments.push({ kind: "move", from: now, step, learned: undefined });
            try {
              relearn(now);
            } catch (error) {
              runState.segments = saved;
              relearn(now);
              throw error;
            }
            schedule();
          },
          stop: (): void => {
            failed = undefined;
            emit({ kind: "stop", time: clock.now(), run: runId });
            if (runState === undefined || runState.dropped || !live()) return;
            const now = settleBefore();
            if (now < runState.startAt) drop(runState);
            else if (takenOver(state, runState, now)) return;
            else runState.segments.push({ kind: "stop", from: now, frozen: undefined });
            relearn(now);
            schedule();
          },
        };
      },
      remove: <P>(...args: [] | [exit: Move<P>, params: P]): void => {
        failed = undefined;
        let bound: Bound | undefined;
        let step: Step | undefined;
        if (args.length === 2) {
          const [exit, params] = args;
          bound = (use) => use(exit, params);
          step = (t, start) => exit(t, start, params, world);
        }
        emit({ kind: "remove", time: clock.now(), element: id, exit: bound });
        if (!live()) return;
        const now = settleBefore();
        const exitRun =
          step === undefined ? undefined : begin(state.exit, ids++, step, now, undefined);
        state.removing = true;
        try {
          relearn(now);
        } catch (error) {
          if (exitRun !== undefined) drop(exitRun);
          state.removing = false;
          relearn(now);
          throw error;
        }
        schedule();
      },
    };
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
      set: (n: number): void => {
        failed = undefined;
        const now = clock.now();
        emit({ kind: "set", time: now, value: state.id, n });
        let caught: { readonly error: unknown } | undefined;
        const onError = (error: unknown): void => {
          caught ??= { error };
        };
        recover(
          now,
          () => {
            settleBefore();
          },
          onError,
          false,
        );
        const previous = valueAt(state, now);
        setValue(state, now, n, now - 200);
        recover(
          now,
          () => {
            relearn(now);
          },
          onError,
          false,
        );
        recover(
          now,
          () => {
            for (const element of elements) endValueRuns(element, state, now, previous);
          },
          onError,
          true,
        );
        schedule();
        if (caught !== undefined) throw caught.error;
      },
    };
    values.set(handle, state);
    emit({ kind: "value", time: clock.now(), value: state.id, initial });
    return handle;
  };

  return {
    element,
    value,
    draw,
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
