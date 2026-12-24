import { restsAfter } from "./rests.ts";
import type { DeriveInput, Move, Pose } from "./types.ts";

/** What a derived element's function takes for one input: an element's pose, or a group's members' poses. */
export type InputPose = Pose | readonly Pose[];

interface DerivedParams<N> {
  readonly inputs: readonly DeriveInput<N>[];
  readonly fn: (...poses: InputPose[]) => Pose;
}

/** The poses of `inputs`, by a function that gives an element's pose and one that gives a group's members. */
export function posesOf<N>(
  inputs: readonly DeriveInput<N>[],
  poseOf: (element: { readonly id: number }) => Pose,
  membersOf: (group: { readonly id: number }) => readonly { readonly id: number }[],
): InputPose[] {
  return inputs.map((input) =>
    "join" in input ? membersOf(input).map((member) => poseOf(member)) : poseOf(input),
  );
}

/** The move of every derived element: the function of its inputs' poses at the same time. */
export function derived<N>(...[t, start, params, world]: Parameters<Move<DerivedParams<N>>>): Pose {
  const time = start.at + t;
  return params.fn(
    ...posesOf(
      params.inputs,
      (element) => world.poseOf(element, time),
      (group) => world.membersOf?.(group) ?? [],
    ),
  );
}
restsAfter<DerivedParams<unknown>>(derived, () => 0);

export function samePose(a: Pose, b: Pose): boolean {
  if (a === b) return true;
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) return false;
  return names.every((name) => a[name] === b[name]);
}

function isPose(input: InputPose): input is Pose {
  return !Array.isArray(input);
}

function sameInput(a: InputPose, b: InputPose | undefined): boolean {
  if (b === undefined) return false;
  if (isPose(a)) return isPose(b) && samePose(a, b);
  return !isPose(b) && a.length === b.length && a.every((pose, i) => samePose(pose, b[i] ?? {}));
}

/** `fn`, called again only when a pose it takes differs from the last call's. */
export function onNewPoses<T>(fn: (...poses: InputPose[]) => T): (...poses: InputPose[]) => T {
  let last: { readonly poses: readonly InputPose[]; readonly out: T } | undefined;
  return (...poses) => {
    const known = last;
    if (known !== undefined && poses.every((pose, i) => sameInput(pose, known.poses[i])))
      return known.out;
    const out = fn(
      ...poses.map((pose) => (isPose(pose) ? { ...pose } : pose.map((one) => ({ ...one })))),
    );
    last = { poses, out };
    return out;
  };
}

/** Input element ids when `move` is the engine's derived move, else `undefined`. */
export function derivedInputs(move: unknown, params: unknown): readonly number[] | undefined {
  if (move !== derived || typeof params !== "object" || params === null) return undefined;
  const inputs: unknown = Reflect.get(params, "inputs");
  if (!Array.isArray(inputs)) return undefined;
  const ids: number[] = [];
  for (const item of inputs) {
    if (typeof item !== "object" || item === null) continue;
    const id: unknown = Reflect.get(item, "id");
    if (typeof id === "number") ids.push(id);
  }
  return ids;
}
