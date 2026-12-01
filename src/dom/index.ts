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

function cssName(name: string): string {
  return isTransform(name) ? "transform" : name === "opacity" ? "opacity" : `--${name}`;
}

/** A writer for DOM elements: the transform properties as one `transform`, `opacity` as opacity,
 * any other number `n` as `--n`. It clears what a pose stops carrying and skips numbers that are not finite. */
export function createDomWriter(): Writer<HTMLElement> {
  const written = new WeakMap<HTMLElement, Set<string>>();
  return {
    write: (node, given) => {
      const pose: Pose = {};
      for (const [name, value] of Object.entries(given))
        if (Number.isFinite(value)) pose[name] = value;
      const now = new Set<string>();
      const transform = cssTransform(pose);
      if (transform !== "") {
        node.style.transform = transform;
        now.add("transform");
      }
      for (const [name, value] of Object.entries(pose)) {
        if (isTransform(name)) continue;
        node.style.setProperty(cssName(name), String(value));
        now.add(cssName(name));
      }
      for (const property of written.get(node) ?? [])
        if (!now.has(property)) node.style.removeProperty(property);
      written.set(node, now);
    },
    detach: (node) => {
      node.remove();
    },
  };
}
