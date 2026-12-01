import type { Timeline } from "../core/index.ts";

/** Options for `scrubber`: the element to append the bar to (default `document.body`). */
export interface ScrubberOptions {
  readonly parent?: Element;
}

/** Appends a fixed bottom playback bar driving `timeline`; returns a function that removes it. */
export function scrubber(timeline: Timeline, options?: ScrubberOptions): () => void {
  const parent = options?.parent ?? document.body;
  const bar = document.createElement("div");
  bar.style.position = "fixed";
  bar.style.left = "0";
  bar.style.right = "0";
  bar.style.bottom = "0";
  bar.style.zIndex = "2147483647";
  bar.style.display = "flex";
  bar.style.alignItems = "center";
  bar.style.gap = "8px";
  bar.style.padding = "8px 12px";
  bar.style.background = "rgba(18, 18, 18, 0.9)";
  bar.style.color = "#fff";
  bar.style.font = "12px/1 monospace";

  const button = document.createElement("button");
  button.type = "button";

  const range = document.createElement("input");
  range.type = "range";
  range.min = "0";
  range.max = String(timeline.ms);
  range.step = "1";
  range.style.flex = "1";
  range.setAttribute("aria-label", "Scene time in ms");

  const readout = document.createElement("span");

  const sync = (time: number): void => {
    const rounded = Math.round(time);
    range.value = String(rounded);
    readout.textContent = `${rounded} ms`;
    button.textContent = timeline.playing ? "Pause" : "Play";
  };

  const onButtonClick = (): void => {
    if (timeline.playing) timeline.pause();
    else timeline.play();
  };

  const onRangeInput = (): void => {
    const target = Number(range.value);
    timeline.pause();
    timeline.seek(target);
  };

  button.addEventListener("click", onButtonClick);
  range.addEventListener("input", onRangeInput);

  bar.append(button, range, readout);
  parent.append(bar);
  sync(timeline.time);

  const off = timeline.onTime(sync);

  return () => {
    off();
    button.removeEventListener("click", onButtonClick);
    range.removeEventListener("input", onRangeInput);
    bar.remove();
  };
}
