import { THREE_READERS } from "../core/three-reader.ts";

export { THREE_READERS };

export interface ThreeSeen {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly opacity: number;
  readonly hidden: boolean;
}

export type ThreeReader = (names: readonly string[]) => Record<string, ThreeSeen>;

/** Appends a Three.js object reader to the list on `globalThis`. */
export function registerThreeReader(reader: ThreeReader): void {
  const existing: unknown = Reflect.get(globalThis, THREE_READERS);
  if (Array.isArray(existing)) {
    existing.push(reader);
  } else {
    Reflect.set(globalThis, THREE_READERS, [reader]);
  }
}
