import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  type Move,
  type World,
} from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";
import { follow, springTo } from "gerak/moves";

const nudge: Move<{ readonly by: number }> = (t, start, params) =>
  t > 100 ? null : { x: (start.pose.x ?? 0) + params.by };

const peek: Move<{ readonly target: { readonly id: number } }> = (t, start, params, world: World) =>
  world.poseOf(params.target, start.at + t);

const clock = createManualClock();
const engine = createEngine({ clock, writer: createCollectingWriter<object>(clock) });
const leader = engine.element({}, { x: 0 });
leader.run(nudge, { by: 4 });
leader.run(springTo, { to: { x: 10 } });
engine.element({}, { x: 0 }).run(follow, { target: leader, offset: { x: 5 }, ms: 100 });
engine.element({}, { x: 0 }).run(peek, { target: leader });

export const live = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
