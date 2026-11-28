import { envelopeAt, insertEvent } from "./envelope.ts";
import {
  compose,
  createLane,
  forget,
  insertRun,
  lanesInOrder,
  learnStarted,
  moving,
  prune,
  takenOver,
  type ElementState,
  type LaneState,
  type RunState,
  type Segment,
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

const MAIN = "main";

function samePose(a: Pose, b: Pose): boolean {
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) return false;
  return names.every((name) => a[name] === b[name]);
}

export function createEngine<N>(options: EngineOptions<N>): Engine<N> {
  const { clock, writer } = options;
  const elements: ElementState<N>[] = [];
  const listeners = new Set<(call: Call<N>) => void>();
  const valueIds = new Map<Value, number>();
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

  const valueId = (value: Value): number => {
    const id = valueIds.get(value);
    if (id === undefined) throw new TypeError("gerak: this value was not made by this engine");
    return id;
  };

  const active = (element: ElementState<N>, now: number): boolean => {
    if (element.written === undefined || element.removing) return true;
    for (const lane of lanesInOrder(element)) {
      for (const run of lane.runs) {
        if (run.startAt > now) return true;
        if (moving(element, run, now)) return true;
      }
    }
    return lanesInOrder(element).some((lane) => fading(lane, now));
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

  const detach = (element: ElementState<N>): void => {
    const at = elements.indexOf(element);
    if (at >= 0) elements.splice(at, 1);
    writer.detach(element.node);
  };

  const declare = (element: ElementState<N>, name: string, lane: LaneOptions): LaneState<N> => {
    const weight = lane.weight ?? 1;
    const existing = element.lanes.find((candidate) => candidate.name === name);
    const highest = Math.max(...element.lanes.map((candidate) => candidate.order));
    if (existing !== undefined) {
      existing.mode = lane.mode;
      existing.order = lane.order ?? existing.order;
      existing.weight = weight;
      return existing;
    }
    const created = createLane<N>(
      name,
      lane.mode,
      lane.order ?? highest + 1,
      element.lanes.length,
      weight,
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
      lanes: [createLane<N>(MAIN, "replace", 0, 0, 1)],
      exit: createLane<N>("", "replace", Number.POSITIVE_INFINITY, -1, 1),
      removing: false,
      written: undefined,
    };
    elements.push(state);
    const live = (): boolean => elements.includes(state) && !state.removing;
    const changed = (): void => {
      const now = clock.now();
      forget(state, now);
      learnStarted(state, now);
      schedule();
    };

    const begin = (lane: LaneState<N>, step: Step, startAt: number, time?: Value): RunState<N> => {
      const runId = ids++;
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
    schedule();

    return {
      node,
      lane: (name: string, lane: LaneOptions): void => {
        if (!live()) return;
        declare(state, name, lane);
        emit({
          kind: "lane",
          time: clock.now(),
          element: id,
          name,
          mode: lane.mode,
          order: lane.order,
          weight: weightCall(lane.weight),
        });
        changed();
      },
      release: (name: string, release: ReleaseOptions): void => {
        const lane = state.lanes.find((candidate) => candidate.name === name);
        if (!live() || lane === undefined) return;
        const now = clock.now();
        insertEvent(lane.events, { kind: "release", at: now, ms: release.ms, seq: seq++ });
        emit({ kind: "release", time: now, element: id, name, ms: release.ms });
        changed();
      },
      run: <P>(move: Move<P>, params: P, runOptions: RunOptions = {}): Run<P> => {
        const now = clock.now();
        const laneName = runOptions.lane ?? MAIN;
        const startAt = Math.max(runOptions.at ?? now, now);
        const runState = live()
          ? begin(
              state.lanes.find((candidate) => candidate.name === laneName) ??
                declare(state, laneName, { mode: "add" }),
              (t, start) => move(t, start, params),
              startAt,
              runOptions.time,
            )
          : undefined;
        const bound: Bound = (use) => use(move, params);
        emit({
          kind: "run",
          time: now,
          element: id,
          run: runState?.id ?? -1,
          lane: laneName,
          at: runOptions.at,
          value: runOptions.time === undefined ? undefined : valueId(runOptions.time),
          bound,
        });
        if (runState !== undefined) changed();
        return {
          change: (next: P): void => {
            emit({ kind: "change", time: clock.now(), run: runState?.id ?? -1, params: next });
            if (runState === undefined || !live()) return;
            const at = clock.now();
            const step: Step = (t, start) => move(t, start, next);
            if (at < runState.startAt)
              runState.segments = [
                { kind: "move", from: runState.startAt, step, learned: undefined },
              ];
            else if (takenOver(state, runState, at)) return;
            else runState.segments.push({ kind: "move", from: at, step, learned: undefined });
            changed();
          },
          stop: (): void => {
            emit({ kind: "stop", time: clock.now(), run: runState?.id ?? -1 });
            if (runState === undefined || !live()) return;
            const at = clock.now();
            if (at < runState.startAt) {
              drop(runState);
            } else if (takenOver(state, runState, at)) return;
            else runState.segments.push(stopAt(at));
            changed();
          },
        };
      },
      remove: <P>(...args: [] | [exit: Move<P>, params: P]): void => {
        const now = clock.now();
        if (!live()) return;
        let bound: Bound | undefined;
        if (args.length === 2) {
          const [exit, params] = args;
          bound = (use) => use(exit, params);
          begin(state.exit, (t, start) => exit(t, start, params), now);
        }
        state.removing = true;
        emit({ kind: "remove", time: now, element: id, exit: bound });
        changed();
      },
    };
  };

  const value = (initial: number): Value => {
    const id = ids++;
    let current = initial;
    const handle: Value = {
      get current() {
        return current;
      },
      set: (n: number): void => {
        current = n;
        emit({ kind: "set", time: clock.now(), value: id, n });
        schedule();
      },
    };
    valueIds.set(handle, id);
    emit({ kind: "value", time: clock.now(), value: id, initial });
    return handle;
  };

  const weightCall = (weight: number | Value | undefined): Weight | undefined => {
    if (weight === undefined) return undefined;
    if (typeof weight === "number") return { kind: "fixed", n: weight };
    return { kind: "value", value: valueId(weight) };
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

function fading<N>(lane: LaneState<N>, now: number): boolean {
  return envelopeAt(lane.events, now, lane.epoch).fading;
}

function stopAt(at: number): Segment {
  return { kind: "stop", from: at, frozen: undefined };
}

function drop<N>(run: RunState<N>): void {
  run.dropped = true;
  const lane = run.lane;
  const at = lane.runs.indexOf(run);
  if (at >= 0) lane.runs.splice(at, 1);
  lane.events = lane.events.filter((event) => event.kind !== "start" || event.seq !== run.seq);
}
