import type { Clock, Engine } from "./types.ts";

/** What a motion module receives: the engine, its clock, and a factory for named nodes. */
export interface MotionScene<N> {
  readonly engine: Engine<N>;
  readonly clock: Clock;
  node(name: string, props?: Readonly<Record<string, unknown>>): N;
}

/** Named input functions returned by a motion module. */
export type MotionInputs = Readonly<Record<string, (...args: never[]) => unknown>>;

/** A motion module's default export: builds elements on the engine and returns its inputs. */
export type Motion<N> = (scene: MotionScene<N>) => MotionInputs;
