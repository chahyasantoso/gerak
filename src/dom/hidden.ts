import type { PausableTime } from "../core/index.ts";

/** Pauses `time` while `element` is off screen or the tab is hidden, and resumes it when neither is. A time the page
 * had already paused stays paused. Returns a function that stops it and resumes what it paused. */
export function pauseWhenHidden(time: PausableTime, element: Element): () => void {
  let onScreen = true;
  let paused = false;

  const update = (hidden: boolean): void => {
    if (hidden && time.running) {
      time.pause();
      paused = true;
    } else if (!hidden && paused) {
      paused = false;
      time.resume();
    }
  };
  const look = (): void => update(!onScreen || document.hidden);

  const observer = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)?.isIntersecting ?? onScreen;
    look();
  });
  observer.observe(element);
  document.addEventListener("visibilitychange", look);
  look();

  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", look);
    update(false);
  };
}
