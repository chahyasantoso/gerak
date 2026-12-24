import { applyLane, identity, travels } from "./compose.ts";
import { envelopeAt, type FadeEvent } from "./envelope.ts";
import type { LaneMode, Pose, RunStatus, Start } from "./types.ts";
import { readValue, sampleTime, settling, valueAt, withSample, type ValueState } from "./value.ts";

export type Step = (t: number, start: Start) => Pose | null;

/** What a move segment learns at its start: the start it gets, and the properties it returns. */
interface Learned {
  readonly start: Start;
  readonly props: ReadonlySet<string>;
  rest: Pose | undefined;
  /** The latest run time at which the move was seen returning a pose. */
  seen: number;
  /** What earlier segments of the run wrote that this one does not, held where it was at the change. */
  readonly held: Pose;
  /** For a run on a value, the time of the set that made the move return null. */
  endedAt: number | undefined;
  /** What the run's clock read at the segment's start, so the move's time is counted from there. */
  readonly from: number;
  /** The pose the move ends at, null when it never ends; undefined until a still segment asks. */
  end: Pose | null | undefined;
}

export type LaneWeight =
  | { readonly kind: "fixed"; readonly n: number }
  | { readonly kind: "value"; readonly value: ValueState };

export type Segment =
  | {
      readonly kind: "move";
      readonly from: number;
      readonly step: Step;
      /** The move's time from which its pose changes only with what it reads, when it has one. */
      readonly restsFrom: number | undefined;
      learned: Learned | undefined;
      /** The clock time from which the visitor sees no travel, for a page with reduced motion. */
      still: number | undefined;
      /** ms that ended stills have held a move that never ends, so it goes on from where it was. */
      waited: number;
    }
  | { readonly kind: "stop"; readonly from: number; frozen: Pose | undefined };

export interface RunState<N> {
  readonly id: number;
  readonly seq: number;
  readonly lane: LaneState<N>;
  /** The move function's name, or "anonymous". */
  readonly move: string;
  readonly startAt: number;
  readonly time: ValueState | undefined;
  segments: Segment[];
  /** Properties claimed by segments that were folded away. */
  readonly claimed: Set<string>;
  dropped: boolean;
  /** Whether it plays as it is with reduced motion: the page asked, or the visitor's own value drives it. */
  readonly plays: boolean;
  /** Whether its move has read another element, and so follows one that is still already. */
  reads: boolean;
}

export type MoveSegment = Extract<Segment, { readonly kind: "move" }>;

export interface LaneState<N> {
  readonly name: string;
  mode: LaneMode;
  order: number;
  readonly index: number;
  weight: LaneWeight;
  readonly runs: RunState<N>[];
  events: FadeEvent[];
  epoch: number;
}

export interface ElementState<N> {
  readonly id: number;
  readonly node: N;
  readonly rest: Pose;
  readonly lanes: LaneState<N>[];
  readonly exit: LaneState<N>;
  /** `lanes` in composing order with the exit lane last; undefined after a lane is declared or reordered. */
  ordered: readonly LaneState<N>[] | undefined;
  removeAt: number | undefined;
  written: Pose | undefined;
  /** The elements its moves have read, and those whose moves have read it. */
  readonly reads: Set<ElementState<N>>;
  readonly readBy: Set<ElementState<N>>;
  /** The time of the first draw since which nothing moves it; undefined while something may. */
  restedAt: number | undefined;
  /** Whether it, and all it reads, is at rest: until a call wakes it, its pose is the one written. */
  asleep: boolean;
}

/** The elements, and every one that reads one of them, directly or through others. */
export function withReaders<N>(from: Iterable<ElementState<N>>): Set<ElementState<N>> {
  const found = new Set(from);
  // A set goes on with what is added while it is walked.
  for (const element of found) for (const reader of element.readBy) found.add(reader);
  return found;
}

/** Notes what a draw at `now` saw. An element sleeps a draw after its last motion, once its old runs are pruned. */
export function settle<N>(element: ElementState<N>, now: number, active: boolean): void {
  if (active) {
    element.restedAt = undefined;
    return;
  }
  element.restedAt ??= now;
  if (now - 1 < element.restedAt) return;
  for (const read of element.reads) if (!read.asleep) return;
  element.asleep = true;
}

export function wake<N>(element: ElementState<N>): void {
  element.asleep = false;
  element.restedAt = undefined;
}

export function createLane<N>(
  name: string,
  mode: LaneMode,
  order: number,
  index: number,
  weight: LaneWeight,
): LaneState<N> {
  return {
    name,
    mode,
    order,
    index,
    weight,
    runs: [],
    events: [],
    epoch: Number.NEGATIVE_INFINITY,
  };
}

/** The lanes from the lowest order up, ties in the order they were declared, the exit lane last. */
export function lanesInOrder<N>(element: ElementState<N>): readonly LaneState<N>[] {
  element.ordered ??= [
    ...[...element.lanes].sort((a, b) => a.order - b.order || a.index - b.index),
    element.exit,
  ];
  return element.ordered;
}

/** Inserts a run, keeping the lane's runs ordered by start time and then by when they were made. */
export function insertRun<N>(lane: LaneState<N>, run: RunState<N>): void {
  let i = lane.runs.length;
  while (i > 0) {
    const before = lane.runs[i - 1];
    if (before === undefined || before.startAt <= run.startAt) break;
    i -= 1;
  }
  lane.runs.splice(i, 0, run);
}

function weightAt<N>(lane: LaneState<N>, time: number): number {
  const weight = lane.weight;
  switch (weight.kind) {
    case "fixed":
      return Math.min(1, Math.max(0, weight.n));
    case "value":
      return Math.min(1, Math.max(0, readValue(weight.value, time)));
  }
}

/** The element's pose at `time`: every lane below `stop` composed over the rest pose. */
export function compose<N>(element: ElementState<N>, time: number, stop?: LaneState<N>): Pose {
  let pose: Pose = { ...element.rest };
  for (const lane of lanesInOrder(element)) {
    if (lane === stop) break;
    if (lane.runs.length === 0) continue;
    const envelope = envelopeAt(lane.events, time, lane.epoch);
    const own = lanePose(element, lane, time, undefined, envelope.epoch);
    if (Object.keys(own).length > 0) {
      const weight = weightAt(lane, time);
      pose = applyLane(pose, own, lane.mode, weight * envelope.weight, weight * envelope.travel);
    }
  }
  return pose;
}

interface Cut<N> {
  readonly run: RunState<N>;
  readonly before: number;
}

/** `time`, or while a start is learned the start itself for a still segment: it was already where it is, so the
 * jump that put it there is no speed. */
function seenAt(segment: Segment | undefined, time: number): number {
  return segment?.kind === "move" && segment.still !== undefined ? sampleTime(time) : time;
}

function started<N>(run: RunState<N>, time: number): boolean {
  return run.startAt <= seenAt(run.segments[0], time);
}

/** A lane's own pose at `time`: for each property, the latest run that has claimed it. With a cut,
 * only the runs before the cut's run and that run's segments before `before` count. */
export function lanePose<N>(
  element: ElementState<N>,
  lane: LaneState<N>,
  time: number,
  cut?: Cut<N>,
  epoch = envelopeAt(lane.events, time, lane.epoch).epoch,
): Pose {
  const [only] = lane.runs;
  if (only !== undefined && lane.runs.length === 1 && cut === undefined)
    return !started(only, time) || only.startAt < epoch ? {} : (runPose(element, only, time) ?? {});
  const counted: { run: RunState<N>; limit: number }[] = [];
  for (const run of lane.runs) {
    if (cut !== undefined && run === cut.run) {
      if (started(run, time) && run.startAt >= epoch) counted.push({ run, limit: cut.before });
      break;
    }
    if (!started(run, time) || run.startAt < epoch) continue;
    counted.push({ run, limit: run.segments.length });
  }
  const claimed = new Set<string>();
  const pose: Pose = {};
  for (let i = counted.length - 1; i >= 0; i -= 1) {
    const entry = counted[i];
    if (entry === undefined) continue;
    const own = runPose(element, entry.run, time, entry.limit);
    if (own !== undefined)
      for (const [name, value] of Object.entries(own)) if (!claimed.has(name)) pose[name] = value;
    for (const name of claims(element, entry.run, time, entry.limit)) claimed.add(name);
  }
  return pose;
}

/** Every property the run has returned by `time`, in segments before `limit`. */
export function claims<N>(
  element: ElementState<N>,
  run: RunState<N>,
  time: number,
  limit = run.segments.length,
): Set<string> {
  const names = new Set(run.claimed);
  run.segments.forEach((segment, i) => {
    if (i >= limit || segment.from > seenAt(segment, time)) return;
    switch (segment.kind) {
      case "move":
        for (const name of learn(element, run, i).props) names.add(name);
        break;
      case "stop":
        break;
    }
  });
  return names;
}

/** What the run's clock reads at `time`: a pausable time's own ms, or the engine's time. */
function clockOf<N>(run: RunState<N>, time: number): number {
  return run.time?.kind === "pausable" ? valueAt(run.time, time) : time;
}

/** The value whose number the move takes as its time, when the run is on one rather than on a clock. */
function numberOf<N>(run: RunState<N>): ValueState | undefined {
  return run.time?.kind === "pausable" ? undefined : run.time;
}

function segmentAt<N>(run: RunState<N>, time: number, limit: number): number {
  for (let i = Math.min(limit, run.segments.length) - 1; i >= 0; i -= 1) {
    const segment = run.segments[i];
    if (segment !== undefined && segment.from <= seenAt(segment, time)) return i;
  }
  return -1;
}

/** The run's own pose at `time` from its segments before `limit`, or undefined before it starts. */
export function runPose<N>(
  element: ElementState<N>,
  run: RunState<N>,
  time: number,
  limit = run.segments.length,
): Pose | undefined {
  const i = segmentAt(run, time, limit);
  const segment = run.segments[i];
  if (segment === undefined) return undefined;
  switch (segment.kind) {
    case "stop":
      segment.frozen ??= runPose(element, run, segment.from, i) ?? {};
      return segment.frozen;
    case "move": {
      const learned = learn(element, run, i);
      const at = seenAt(segment, time);
      const pose = movePose(segment.step, learned, numberOf(run), timeIn(run, segment, time), time);
      if (!isStill(run, segment, at)) return { ...learned.held, ...pose };
      const shown = { ...learned.held, ...stillPose(element, run, segment, learned) };
      for (const [name, value] of Object.entries(pose)) if (!travels(name)) shown[name] = value;
      return shown;
    }
  }
}

/** Whether the move changes a property that a still segment goes on changing. */
function fades(learned: Learned): boolean {
  return [...learned.props].some((name) => !travels(name));
}

/** The move's own time at clock `time`: ms of the run's clock since the segment began, less what it was held. */
function timeIn<N>(run: RunState<N>, segment: MoveSegment, time: number): number {
  const from = segment.learned?.from ?? clockOf(run, segment.from);
  const t = clockOf(run, time) - from - segment.waited;
  return segment.still === undefined ? t : Math.max(0, t);
}

/** Whether the segment's travel is still at `time`. A run that reads another element moves only as that one does. */
function isStill<N>(run: RunState<N>, segment: MoveSegment, time: number): boolean {
  return segment.still !== undefined && time >= segment.still && !run.reads;
}

/** Where a still segment stands: at its end, or where it was when it has none or takes its element away. */
function stillPose<N>(
  element: ElementState<N>,
  run: RunState<N>,
  segment: MoveSegment,
  learned: Learned,
): Pose {
  const end = run.lane === element.exit ? null : endOf(segment.step, learned);
  if (end !== null) return end;
  const held = timeIn(run, segment, segment.still ?? segment.from);
  return movePose(segment.step, learned, undefined, held, segment.from);
}

/** How long, in ms, a move may take and still have an end. */
const LONGEST = 2 ** 22;

/** The pose the move ends at, or null when it gives one for as long as it is asked. */
function endOf(step: Step, learned: Learned): Pose | null {
  if (learned.end !== undefined) return learned.end;
  let t = 1;
  while (t < LONGEST && step(t, learned.start) !== null) t *= 2;
  learned.end = t < LONGEST ? restOf(step, learned, t) : null;
  return learned.end;
}

function movePose(
  step: Step,
  learned: Learned,
  value: ValueState | undefined,
  t: number,
  time: number,
): Pose {
  if (value === undefined) {
    const pose = step(t, learned.start);
    if (pose === null) return restOf(step, learned, t);
    if (t > learned.seen) learned.seen = t;
    return pose;
  }
  if (!ended(learned, time)) {
    const pose = step(readValue(value, time), learned.start);
    if (pose !== null) return pose;
  }
  return learned.rest ?? pick(learned.start.pose, learned.props);
}

/** Whether the run's segment at `time` is still moving: started, on a clock that runs and not yet null,
 * or on a smoothed value that has not yet landed. One that only repeats what it reads is not: that is. */
export function moving<N>(element: ElementState<N>, run: RunState<N>, time: number): boolean {
  const i = segmentAt(run, time, run.segments.length);
  const segment = run.segments[i];
  if (segment === undefined) return false;
  switch (segment.kind) {
    case "stop":
      return false;
    case "move": {
      const value = numberOf(run);
      if (value !== undefined) return settling(value, time);
      if (run.time !== undefined && !settling(run.time, time)) return false;
      const learned = learn(element, run, i);
      if (isStill(run, segment, time) && !fades(learned)) return false;
      const t = timeIn(run, segment, time);
      if (segment.restsFrom !== undefined && t >= segment.restsFrom) return false;
      return segment.step(t, learned.start) !== null;
    }
  }
}

/** Where the run is at clock `time`: before its start, moving, past the null of its move, or stopped. */
export function runStatus<N>(element: ElementState<N>, run: RunState<N>, time: number): RunStatus {
  const i = segmentAt(run, time, run.segments.length);
  const segment = run.segments[i];
  if (segment === undefined) return "waiting";
  switch (segment.kind) {
    case "stop":
      return "stopped";
    case "move": {
      const learned = learn(element, run, i);
      if (numberOf(run) !== undefined) return ended(learned, time) ? "ended" : "running";
      if (isStill(run, segment, time) && !fades(learned))
        return endOf(segment.step, learned) === null ? "running" : "ended";
      return segment.step(timeIn(run, segment, time), learned.start) === null ? "ended" : "running";
    }
  }
}

function ended(learned: Learned, time: number): boolean {
  return learned.endedAt !== undefined && sampleTime(time) >= learned.endedAt;
}

/** Marks each run on `value` whose move returns null for the number set at `at` as ended there,
 * resting at the pose it had for `before`, the number the value had until then. */
export function endValueRuns<N>(
  element: ElementState<N>,
  value: ValueState,
  at: number,
  before: number,
): void {
  for (const lane of lanesInOrder(element))
    for (const run of lane.runs) {
      if (run.time !== value) continue;
      const i = segmentAt(run, at, run.segments.length);
      const segment = run.segments[i];
      if (segment === undefined) continue;
      switch (segment.kind) {
        case "stop":
          break;
        case "move": {
          const learned = learn(element, run, i);
          if (learned.endedAt !== undefined) break;
          if (segment.step(valueAt(value, at), learned.start) !== null) break;
          learned.endedAt = at;
          learned.rest =
            segment.step(before, learned.start) ?? pick(learned.start.pose, learned.props);
          break;
        }
      }
    }
}

/** The pose at the last whole ms of the move's time at which it returned one; `t` is a time it returned
 * null. The search starts from the last whole ms at or before a time it was seen returning one. */
function restOf(step: Step, learned: Learned, t: number): Pose {
  if (learned.rest !== undefined) return learned.rest;
  let low = Math.floor(learned.seen);
  const first = step(low, learned.start);
  if (first === null) {
    learned.rest = {};
    return learned.rest;
  }
  let lowPose = first;
  let high = Math.max(1, Math.ceil(t));
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    const pose = step(middle, learned.start);
    if (pose === null) high = middle;
    else {
      low = middle;
      lowPose = pose;
    }
  }
  learned.rest = lowPose;
  return lowPose;
}

function pick(pose: Pose, names: ReadonlySet<string>): Pose {
  const out: Pose = {};
  for (const name of names) {
    const value = pose[name];
    if (value !== undefined) out[name] = value;
  }
  return out;
}

/** The segment's start, learned once: its lane's own pose and speed at its start per property;
 * one nothing in the lane has written comes from below, or is the identity. */
export function learn<N>(element: ElementState<N>, run: RunState<N>, i: number): Learned {
  const segment = run.segments[i];
  if (segment === undefined) throw new RangeError(`gerak: run ${run.id} has no segment ${i}`);
  switch (segment.kind) {
    case "stop":
      throw new RangeError(`gerak: segment ${i} of run ${run.id} is a stop`);
    case "move":
      return segment.learned ?? learnMove(element, run, i, segment);
  }
}

function learnMove<N>(
  element: ElementState<N>,
  run: RunState<N>,
  i: number,
  segment: MoveSegment,
): Learned {
  const lane = run.lane;
  const at = segment.from;
  const epoch = envelopeAt(lane.events, at, lane.epoch).epoch;
  const viewAt = (time: number): Pose => {
    const own = lanePose(element, lane, time, { run, before: i }, epoch);
    const below = compose(element, time, lane);
    const names = new Set([
      ...Object.keys(element.rest),
      ...Object.keys(below),
      ...Object.keys(own),
    ]);
    const view: Pose = {};
    for (const name of names) view[name] = own[name] ?? fallback(lane.mode, below, name);
    return view;
  };
  return withSample(undefined, () => {
    const now = viewAt(at);
    const before = withSample(at, () => viewAt(at - 1));
    const speed: Pose = {};
    for (const [name, value] of Object.entries(now))
      speed[name] = (value - (before[name] ?? value)) * 1000;
    const mode = lane.mode;
    const probe = segment.step(0, { at, pose: now, speed, mode });
    const props = new Set(probe === null ? [] : Object.keys(probe));
    // A key the move returns that nothing has written starts at its identity, at rest.
    for (const name of props)
      if (!(name in now)) {
        now[name] = identity(name);
        speed[name] = 0;
      }
    const held: Pose = {};
    if (i > 0)
      for (const [name, value] of Object.entries(runPose(element, run, at, i) ?? {}))
        if (!props.has(name)) held[name] = value;
    const begun: Start = { at, pose: pick(now, props), speed: pick(speed, props), mode };
    const value = numberOf(run);
    const done = value !== undefined && segment.step(readValue(value, at), begun) === null;
    const learned: Learned = {
      start: begun,
      props,
      held,
      rest: undefined,
      endedAt: done ? at : undefined,
      seen: 0,
      from: clockOf(run, at),
      end: undefined,
    };
    segment.learned = learned;
    return learned;
  });
}

function fallback(mode: LaneMode, below: Pose, name: string): number {
  switch (mode) {
    case "replace":
      return below[name] ?? identity(name);
    case "add":
      return identity(name);
  }
}

/** Forgets what segments starting at or after `time` learned, since a call at `time` may change it. */
export function forget<N>(element: ElementState<N>, time: number): void {
  for (const lane of lanesInOrder(element))
    for (const run of lane.runs)
      for (const segment of run.segments) {
        if (segment.from < time) continue;
        switch (segment.kind) {
          case "move":
            segment.learned = undefined;
            break;
          case "stop":
            segment.frozen = undefined;
            break;
        }
      }
}

/** Learns, now, every segment that starts at or before `now` and has not learned yet. */
export function learnStarted<N>(element: ElementState<N>, now: number): void {
  for (const lane of lanesInOrder(element))
    for (const run of lane.runs)
      run.segments.forEach((segment, i) => {
        if (segment.from > now) return;
        switch (segment.kind) {
          case "move":
            learn(element, run, i);
            break;
          case "stop":
            runPose(element, run, segment.from, i + 1);
            break;
        }
      });
}

/** Stills what the clock moves from `now` on, or sets it going again: a move that has an end stays there, one that
 * never ends goes on from where it was held. */
export function reduceElement<N>(element: ElementState<N>, on: boolean, now: number): void {
  for (const lane of lanesInOrder(element))
    for (const run of lane.runs) {
      if (run.plays) continue;
      run.segments.forEach((segment, i) => {
        if (segment.kind !== "move") return;
        if (on) segment.still ??= Math.max(now, segment.from);
        else if (segment.still !== undefined && segment.from > now) segment.still = undefined;
        else if (segment.still !== undefined) {
          const learned = learn(element, run, i);
          // A run that reads another element was never held, and has no end to look for.
          if (!run.reads) {
            if (endOf(segment.step, learned) !== null) return;
            segment.waited += clockOf(run, now) - clockOf(run, segment.still);
          }
          segment.still = undefined;
        }
      });
    }
}

/** Whether a still segment or release has begun by `now` that is not in `drawn` yet; it is after. The element goes
 * there in one frame, on purpose. */
export function leaps<N>(element: ElementState<N>, now: number, drawn: WeakSet<object>): boolean {
  let any = false;
  const take = (leap: object, at: number | undefined): void => {
    if (at === undefined || at > now || drawn.has(leap)) return;
    drawn.add(leap);
    any = true;
  };
  for (const lane of lanesInOrder(element)) {
    for (const run of lane.runs)
      for (const segment of run.segments) if (segment.kind === "move") take(segment, segment.still);
    for (const event of lane.events)
      if (event.kind === "release" && event.still === true) take(event, event.at);
  }
  return any;
}

/** Whether every property the run has claimed by `time` has been claimed by a later run in its lane. */
export function takenOver<N>(element: ElementState<N>, run: RunState<N>, time: number): boolean {
  if (run.dropped) return true;
  if (run.startAt > time || run.segments.some((segment) => segment.from > time)) return false;
  const lane = run.lane;
  const at = lane.runs.indexOf(run);
  if (at < 0) return true;
  if (at === lane.runs.length - 1) return claims(element, run, time).size === 0;
  const later = new Set<string>();
  for (const other of lane.runs.slice(at + 1))
    if (other.startAt <= time) for (const name of claims(element, other, time)) later.add(name);
  for (const name of claims(element, run, time)) if (!later.has(name)) return false;
  return true;
}

/** Drops what no query at or after `time` can see: runs a release emptied out, runs a later run
 * has fully taken over, and segments a later segment replaced. */
export function prune<N>(element: ElementState<N>, time: number): void {
  for (const lane of lanesInOrder(element)) {
    if (lane.runs.length === 0 && lane.events.length === 0) continue;
    const envelope = envelopeAt(lane.events, time, lane.epoch);
    if (!envelope.fading && envelope.weight === 1) {
      lane.epoch = envelope.epoch;
      lane.events = lane.events.filter((event) => event.at > time);
    }
    const kept = lane.runs.filter((run) => {
      const gone = run.startAt < envelope.epoch || takenOver(element, run, time);
      if (gone) run.dropped = true;
      return !gone;
    });
    lane.runs.splice(0, lane.runs.length, ...kept);
    for (const run of lane.runs) fold(element, run, time);
  }
}

function fold<N>(element: ElementState<N>, run: RunState<N>, time: number): void {
  const last = run.segments.length - 1;
  const latest = run.segments[last];
  if (last < 1 || latest === undefined || latest.from > time) return;
  switch (latest.kind) {
    case "move":
      learn(element, run, last);
      break;
    case "stop":
      runPose(element, run, latest.from, last + 1);
      break;
  }
  for (const name of claims(element, run, time, last)) run.claimed.add(name);
  run.segments = [latest];
}
