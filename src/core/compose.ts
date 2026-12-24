import type { LaneMode, Pose } from "./types.ts";

const MULTIPLIED: ReadonlySet<string> = new Set(["scale", "scaleX", "scaleY", "scaleZ", "opacity"]);

/** Whether an `add` lane multiplies this property rather than adding to it. */
export function multiplies(name: string): boolean {
  return MULTIPLIED.has(name);
}

/** The value that changes nothing when combined: 1 where the table multiplies, 0 elsewhere. */
export function identity(name: string): number {
  return multiplies(name) ? 1 : 0;
}

/** Whether changing the property moves the element, so a visitor who asked for less motion does not see it change. */
export function travels(name: string): boolean {
  return name !== "opacity";
}

/** Composes one lane's own pose over what is below it, at the lane's weight from 0 to 1; `travel` is the weight of
 * the properties that move it. */
export function applyLane(
  below: Pose,
  own: Pose,
  mode: LaneMode,
  fade: number,
  travel: number,
): Pose {
  const out: Pose = { ...below };
  for (const [name, value] of Object.entries(own)) {
    const under = below[name] ?? identity(name);
    const weight = travels(name) ? travel : fade;
    switch (mode) {
      case "replace":
        out[name] = weight === 1 ? value : under + (value - under) * weight;
        break;
      case "add": {
        const base = identity(name);
        const scaled = weight === 1 ? value : base + (value - base) * weight;
        out[name] = multiplies(name) ? under * scaled : under + scaled;
        break;
      }
    }
  }
  return out;
}
