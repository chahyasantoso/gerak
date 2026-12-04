import type { Writer } from "../core/index.ts";

/** A writer that writes nothing and renders once per tick that called `mark`. */
export interface RenderOnce extends Writer<unknown> {
  readonly mark: () => void;
  readonly flush: () => void;
}

/** Lets writers sharing a renderer take `render: frame.mark`; put it last in `composeWriters`, so its
 * `flush` calls `render()` once when any of them marked since the last flush. */
export function renderOnce(render: () => void): RenderOnce {
  let marked = false;
  return {
    write: () => {},
    detach: () => {},
    mark: () => {
      marked = true;
    },
    flush: () => {
      if (!marked) return;
      marked = false;
      render();
    },
  };
}
