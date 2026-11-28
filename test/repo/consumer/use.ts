import { createCollectingWriter, createEngine, createManualClock, type Move } from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";

const nudge: Move<{ readonly by: number }> = (t, start, params) =>
  t > 100 ? null : { x: (start.pose.x ?? 0) + params.by };

const clock = createManualClock();
const engine = createEngine({ clock, writer: createCollectingWriter<object>(clock) });
engine.element({}, { x: 0 }).run(nudge, { by: 4 });

export const live = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
