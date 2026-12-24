import type { Element, Engine, Move, Pose, ReleaseOptions, Run, Value } from "../core/index.ts";
import { carry } from "./carry.ts";
import { glide } from "./glide.ts";
import type { Band } from "./math/band.ts";
import { springEase } from "./math/ease.ts";
import { springFeel } from "./math/spring.ts";

/** The keys a hand moves. */
export type HandAxis = "x" | "y";

export interface HandOptions {
  /** The lane that holds the element, above every lane declared before it; only the hand's motion belongs in it.
   * Default `"hand"`. */
  readonly lane?: string;
  /** The one key to move; default both. */
  readonly axis?: HandAxis;
  /** Edges a key stretches past instead of stopping at. */
  readonly band?: Partial<Readonly<Record<HandAxis, Band>>>;
  /** How it goes back under its other motion after a `drop()` with no move; default 600 ms with a small bounce. */
  readonly back?: Pick<ReleaseOptions, "ms" | "ease">;
}

/** Holds one element: what `drag` in `gerak/dom` drives, or any other input that gives a distance. */
export interface Hand {
  readonly held: boolean;
  /** How fast it is pulled now, in units per second; 0 when it is not held. */
  readonly speed: Readonly<Record<HandAxis, number>>;
  /** The lane it moves the element in, for a run that goes on from a drop. */
  readonly lane: string;
  /** Takes the element where it shows now, mid-motion too. */
  grab(): void;
  /** Puts it `dx` and `dy` from where it was grabbed, in the element's own units. */
  move(dx: number, dy: number): void;
  /** Lets go at the speed it has: it goes back to its other motion. Does nothing when it is not held. */
  drop(): void;
  /** Lets go into `move`, which starts at the speed it has. The element stays in the hand's lane after it. */
  drop<P>(move: Move<P>, params: P): Run<P>;
}

const BACK: Pick<ReleaseOptions, "ms" | "ease"> = {
  ms: 600,
  ease: springEase(springFeel(600, 0.2)),
};

/** The keys as they are, once: a run that starts a lane off from a pose it does not have yet. */
const put: Move<Pose> = (t, _start, pose) => (t >= 1 ? null : { ...pose });

/** Lets something outside the engine pick `element` up, move it and throw it, on top of whatever else moves it. */
export function createHand<N>(
  engine: Engine<N>,
  element: Element<N>,
  options: HandOptions = {},
): Hand {
  const lane = options.lane ?? "hand";
  const keys: readonly HandAxis[] = options.axis === undefined ? ["x", "y"] : [options.axis];
  element.lane(lane, { mode: "replace" });
  let pulls: Readonly<Record<HandAxis, Value>> | undefined;

  const grab = (): void => {
    const shown = element.pose();
    element.release(lane, { ms: 0 });
    const under = element.pose();
    // What the lane still had on its way back stays where it is while it is held.
    const caught = Object.entries(shown).filter(([name, n]) => under[name] !== n);
    if (caught.length > 0) element.run(put, Object.fromEntries(caught), { lane });
    pulls = { x: engine.value(0), y: engine.value(0) };
    for (const prop of keys) {
      const band = options.band?.[prop];
      const from = shown[prop] ?? 0;
      const params = band === undefined ? { prop, from } : { prop, from, band };
      element.run(carry, params, { lane, time: pulls[prop] });
    }
  };

  function drop(): void;
  function drop<P>(move: Move<P>, params: P): Run<P>;
  function drop<P>(...then: [] | [move: Move<P>, params: P]): Run<P> | undefined {
    const held = pulls !== undefined;
    pulls = undefined;
    // A pointer's last place, which `drag` passes, is one argument and no move.
    if (then.length === 2) return element.run(then[0], then[1], { lane });
    if (!held) return undefined;
    element.run(glide, { props: keys }, { lane });
    element.release(lane, options.back ?? BACK);
    return undefined;
  }

  return {
    get held() {
      return pulls !== undefined;
    },
    get speed() {
      return { x: pulls?.x.speed ?? 0, y: pulls?.y.speed ?? 0 };
    },
    lane,
    grab,
    move: (dx, dy) => {
      pulls?.x.set(dx);
      pulls?.y.set(dy);
    },
    drop,
  };
}
