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
} from "./types.ts";
import { createValueState, setValue, valueAt, type ValueState } from "./value.ts";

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
  const listeners = new Set<(call: Call<N>) => void>();
  const values = new WeakMap<Value, ValueState>();
  let ids = 0;
  let seq = 0;
  let scheduled = false;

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
      if (envelopeAt(lane.events, now, lane.epoch).fading) return true;
      for (const run of lane.runs) if (run.startAt > now || moving(element, run, now)) return true;
    }
    return false;
  };

  const detach = (element: ElementState<N>): void => {
    const at = elements.indexOf(element);
    if (at >= 0) elements.splice(at, 1);
    writer.detach(element.node);
  };

  function tick(): void {
    scheduled = false;
    const now = clock.now();
    let again = false;
    for (const element of [...elements]) {
      if (element.removing && element.exit.runs.length === 0) {
        detach(element);
        continue;
      }
      const pose = compose(element, now);
      if (element.written === undefined || !samePose(pose, element.written)) {
        writer.write(element.node, pose);
        element.written = pose;
      }
      const exit = element.exit.runs[0];
      if (element.removing && exit !== undefined && !moving(element, exit, now)) {
        detach(element);
        continue;
      }
      if (active(element, now)) again = true;
      prune(element, now - 1);
    }
    if (again) schedule();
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
    const live = (): boolean => elements.includes(state) && !state.removing;
    /** Fixes what already-started segments learned before a call at now changes the element. */
    const before = (): number => {
      const now = clock.now();
      learnStarted(state, now);
      return now;
    };
    const after = (now: number): void => {
      forget(state, now);
      learnStarted(state, now);
      schedule();
    };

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
        segments: [{ kind: "move", from: startAt, step, learned: undefined }],
        claimed: new Set(),
        dropped: false,
      };
      insertRun(lane, run);
      insertEvent(lane.events, { kind: "start", at: startAt, seq: run.seq });
      return run;
    };

    emit({ kind: "element", time: clock.now(), element: id, node, rest: { ...rest } });
    state.written = { ...state.rest };
    writer.write(node, state.written);
    schedule();

    return {
      node,
      lane: (name: string, lane: LaneOptions): void => {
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
        const now = before();
        declare(state, name, lane.mode, lane.order, weight);
        after(now);
      },
      release: (name: string, release: ReleaseOptions): void => {
        emit({ kind: "release", time: clock.now(), element: id, name, ms: release.ms });
        const lane = state.lanes.find((candidate) => candidate.name === name);
        if (!live() || lane === undefined) return;
        const now = before();
        insertEvent(lane.events, { kind: "release", at: now, ms: release.ms, seq: seq++ });
        after(now);
      },
      run: <P>(move: Move<P>, params: P, runOptions: RunOptions = {}): Run<P> => {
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
          const now = before();
          const lane =
            state.lanes.find((candidate) => candidate.name === laneName) ??
            declare(state, laneName, "add", undefined, undefined);
          const startAt = Math.max(runOptions.at ?? now, now);
          const made = begin(lane, runId, (t, start) => move(t, start, params), startAt, time);
          try {
            after(now);
          } catch (error) {
            drop(made);
            after(now);
            throw error;
          }
          runState = made;
        }
        return {
          change: (next: P): void => {
            emit({ kind: "change", time: clock.now(), run: runId, params: next });
            if (runState === undefined || !live()) return;
            const now = before();
            const step: Step = (t, start) => move(t, start, next);
            if (now < runState.startAt)
              runState.segments = [
                { kind: "move", from: runState.startAt, step, learned: undefined },
              ];
            else if (takenOver(state, runState, now)) return;
            else runState.segments.push({ kind: "move", from: now, step, learned: undefined });
            after(now);
          },
          stop: (): void => {
            emit({ kind: "stop", time: clock.now(), run: runId });
            if (runState === undefined || !live()) return;
            const now = before();
            if (now < runState.startAt) drop(runState);
            else if (takenOver(state, runState, now)) return;
            else runState.segments.push({ kind: "stop", from: now, frozen: undefined });
            after(now);
          },
        };
      },
      remove: <P>(...args: [] | [exit: Move<P>, params: P]): void => {
        let bound: Bound | undefined;
        let step: Step | undefined;
        if (args.length === 2) {
          const [exit, params] = args;
          bound = (use) => use(exit, params);
          step = (t, start) => exit(t, start, params);
        }
        emit({ kind: "remove", time: clock.now(), element: id, exit: bound });
        if (!live()) return;
        const now = before();
        if (step !== undefined) begin(state.exit, ids++, step, now, undefined);
        state.removing = true;
        after(now);
      },
    };
  };

  const value = (initial: number): Value => {
    const state = createValueState(ids++, initial);
    const handle: Value = {
      get current() {
        return valueAt(state, clock.now());
      },
      set: (n: number): void => {
        const now = clock.now();
        emit({ kind: "set", time: now, value: state.id, n });
        for (const element of elements) learnStarted(element, now);
        const previous = valueAt(state, now);
        setValue(state, now, n, now - 1);
        for (const element of elements) {
          forget(element, now);
          learnStarted(element, now);
          endValueRuns(element, state, now, previous);
        }
        schedule();
      },
    };
    values.set(handle, state);
    emit({ kind: "value", time: clock.now(), value: state.id, initial });
    return handle;
  };

  return {
    element,
    value,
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
