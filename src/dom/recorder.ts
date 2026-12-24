import type { Clock } from "../core/index.ts";
import {
  frameLines,
  reportFrames,
  type FrameGap,
  type FrameReport,
  type LongFrame,
} from "./frame-report.ts";

export interface FrameRecorderOptions {
  /** The part of the page that shows now, such as the section in view; default always "page". */
  readonly part?: () => string;
}

/** Notes how the frames of a page come, for a phone with no tools attached. */
export interface FrameRecorder {
  /** The page's clock, noting each frame it draws: hand it to `createEngine`. */
  readonly clock: Clock;
  /** What it saw since it began or was last cleared. */
  report(): FrameReport;
  clear(): void;
  /** Stops noting; the clock goes on as the one it was made from. */
  stop(): void;
  /** Notes again after a `stop`. A recorder notes from when it is made. */
  start(): void;
}

const LONG_FRAME = "long-animation-frame";

/** The script that took the longest in a long frame entry, by its function, its file and what called it. */
function causeIn(entry: PerformanceEntry): string {
  const scripts: unknown = Reflect.get(entry, "scripts");
  let longest = { duration: 0, name: "no script: style, layout or drawing" };
  if (!Array.isArray(scripts)) return longest.name;
  for (const script of scripts) {
    if (typeof script !== "object" || script === null) continue;
    const read = (key: string): string => String(Reflect.get(script, key) ?? "");
    const duration = Number(Reflect.get(script, "duration"));
    if (!(duration > longest.duration)) continue;
    const file = read("sourceURL")
      .replace(/[?#].*$/, "")
      .replace(/^.*\//, "");
    const name = [read("sourceFunctionName"), file, read("invoker")].filter((part) => part !== "");
    longest = { duration, name: name.join(" ") };
  }
  return longest.name;
}

/** Calls `add` for each long frame the browser reports; returns a function that stops it. */
function onLongFrames(add: (frame: LongFrame) => void): () => void {
  if (!PerformanceObserver.supportedEntryTypes.includes(LONG_FRAME)) return () => undefined;
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      add({
        from: entry.startTime,
        to: entry.startTime + entry.duration,
        cause: causeIn(entry),
      });
  });
  observer.observe({ type: LONG_FRAME });
  return () => {
    observer.disconnect();
  };
}

/** The time of the frame the browser is in, the same for all that runs in it. */
function frameTime(): number {
  return Number(document.timeline.currentTime ?? performance.now());
}

/** Wraps the page's clock and notes the time between every two frames in a row that the engine drew. */
export function createFrameRecorder(
  clock: Clock,
  options: FrameRecorderOptions = {},
): FrameRecorder {
  const part = options.part ?? (() => "page");
  let gaps: FrameGap[] = [];
  let long: LongFrame[] = [];
  /** ms of script in each frame the engine drew lately, by the frame's time. */
  const drawn = new Map<number, number>();
  let beforeLast: number | undefined;
  let last: number | undefined;
  /** What ends the noting; undefined while it is stopped. */
  let end: (() => void) | undefined;

  /** What draws in a frame may run after this, so each frame looks at the one before it. */
  const look = (): void => {
    const now = frameTime();
    // A page that loads can run two frames at one time: no time passed between them.
    if (now === last) return;
    if (beforeLast !== undefined && last !== undefined) {
      const script = drawn.get(beforeLast);
      if (script !== undefined && drawn.has(last))
        gaps.push({ part: part(), at: last, gap: last - beforeLast, script });
      drawn.delete(beforeLast);
    }
    beforeLast = last;
    last = now;
  };

  const start = (): void => {
    if (end !== undefined) return;
    const step = (): void => {
      look();
      frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    const stopLong = onLongFrames((one) => long.push(one));
    end = () => {
      cancelAnimationFrame(frame);
      stopLong();
      drawn.clear();
      beforeLast = undefined;
      last = undefined;
    };
  };
  start();

  const noting = (tick: () => void) => (): void => {
    const from = performance.now();
    try {
      tick();
    } finally {
      const at = frameTime();
      drawn.set(at, (drawn.get(at) ?? 0) + performance.now() - from);
    }
  };

  return {
    clock: {
      now: () => clock.now(),
      schedule: (tick) => {
        clock.schedule(end === undefined ? tick : noting(tick));
      },
    },
    report: () => reportFrames(gaps, long),
    clear: () => {
      gaps = [];
      long = [];
    },
    start,
    stop: () => {
      end?.();
      end = undefined;
    },
  };
}

/** Shows what `recorder` saw in a corner of the page, once a second; returns a function that takes it away. */
export function showFrames(recorder: Pick<FrameRecorder, "report">): () => void {
  const box = document.createElement("pre");
  box.ariaHidden = "true";
  box.style.cssText =
    "position:fixed;left:8px;bottom:8px;max-width:calc(100vw - 16px);box-sizing:border-box;z-index:2147483647;" +
    "margin:0;padding:8px 10px;border-radius:8px;background:rgb(0 0 0 / 0.8);color:#fff;font:11px/1.4 monospace;" +
    "white-space:pre-wrap;pointer-events:none";
  const show = (): void => {
    const text = frameLines(recorder.report()).join("\n");
    if (box.textContent !== text) box.textContent = text;
  };
  show();
  document.body.append(box);
  const timer = setInterval(show, 1000);
  return () => {
    clearInterval(timer);
    box.remove();
  };
}
