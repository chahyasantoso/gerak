import type { Clock, Pose, Writer } from "../core/index.ts";

/** The browser clock: `now` is `performance.now()` and a scheduled tick runs at the next animation frame. */
export function createFrameClock(): Clock {
  return {
    now: () => performance.now(),
    schedule: (tick) => {
      requestAnimationFrame(() => tick());
    },
  };
}

const TRANSFORM = ["x", "y", "rotate", "scale", "scaleX", "scaleY"] as const;
type TransformName = (typeof TRANSFORM)[number];

function isTransform(name: string): name is TransformName {
  return TRANSFORM.some((candidate) => candidate === name);
}

/** The pose as one CSS transform: translate first, then rotate, then scale, scaleX and scaleY. */
export function cssTransform(pose: Pose): string {
  const parts: string[] = [];
  if (pose.x !== undefined || pose.y !== undefined)
    parts.push(`translate(${pose.x ?? 0}px, ${pose.y ?? 0}px)`);
  if (pose.rotate !== undefined) parts.push(`rotate(${pose.rotate}deg)`);
  for (const name of ["scale", "scaleX", "scaleY"] as const) {
    const value = pose[name];
    if (value !== undefined) parts.push(`${name}(${value})`);
  }
  return parts.join(" ");
}

/** A writer for DOM elements: the transform properties as one `transform`, `opacity` as opacity,
 * any other number `n` as the CSS variable `--n`; `detach` takes the node out of the page. */
export function createDomWriter(): Writer<HTMLElement> {
  return {
    write: (node, pose) => {
      const transform = cssTransform(pose);
      if (transform !== "") node.style.transform = transform;
      for (const [name, value] of Object.entries(pose)) {
        if (isTransform(name)) continue;
        if (name === "opacity") node.style.opacity = String(value);
        else node.style.setProperty(`--${name}`, String(value));
      }
    },
    detach: (node) => {
      node.remove();
    },
  };
}
