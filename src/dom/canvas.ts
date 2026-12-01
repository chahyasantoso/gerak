import type { Pose, Writer } from "../core/index.ts";
import { clamp } from "../moves/math/numbers.ts";

export interface CanvasWriterOptions<N extends object> {
  readonly canvas: HTMLCanvasElement;
  readonly draw: (context: CanvasRenderingContext2D, node: N, pose: Pose) => void;
}

export type CanvasWriter<N> = Writer<N> & {
  redraw(): void;
};

interface Entry<N> {
  readonly node: N;
  pose: Pose;
  readonly order: number;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

/** A 2D canvas writer: stores poses, draws in z then first-write order on dirty flush or redraw,
 * scales by the canvas buffer-to-CSS ratio, and forgets detached nodes. */
export function createCanvasWriter<N extends object>(
  options: CanvasWriterOptions<N>,
): CanvasWriter<N> {
  const { canvas, draw } = options;
  const context = canvas.getContext("2d");
  if (context === null) throw new TypeError("canvas has no 2D context");

  const entries = new Map<N, Entry<N>>();
  let nextOrder = 0;
  let dirty = false;

  const render = (): void => {
    dirty = false;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    const ratio = canvas.clientWidth === 0 ? 1 : canvas.width / canvas.clientWidth;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const ordered = [...entries.values()].sort(
      (a, b) => finiteOr(a.pose.z, 0) - finiteOr(b.pose.z, 0) || a.order - b.order,
    );
    for (const { node, pose } of ordered) {
      const opacity = clamp(finiteOr(pose.opacity, 1), 0, 1);
      if (opacity === 0) continue;
      const x = finiteOr(pose.x, 0);
      const y = finiteOr(pose.y, 0);
      const rotate = finiteOr(pose.rotate, 0);
      const scale = finiteOr(pose.scale, 1);
      const scaleX = scale * finiteOr(pose.scaleX, 1);
      const scaleY = scale * finiteOr(pose.scaleY, 1);

      context.save();
      try {
        context.beginPath();
        if (x !== 0 || y !== 0) context.translate(x, y);
        if (rotate !== 0) context.rotate((rotate * Math.PI) / 180);
        if (scaleX !== 1 || scaleY !== 1) context.scale(scaleX, scaleY);
        context.globalAlpha = opacity;
        draw(context, node, pose);
      } finally {
        context.restore();
      }
    }
  };

  return {
    write: (node, pose) => {
      const existing = entries.get(node);
      if (existing !== undefined) {
        existing.pose = { ...pose };
      } else {
        entries.set(node, { node, pose: { ...pose }, order: nextOrder });
        nextOrder += 1;
      }
      dirty = true;
    },

    detach: (node) => {
      if (entries.delete(node)) dirty = true;
    },

    flush: () => {
      if (!dirty) return;
      render();
    },

    redraw: () => {
      render();
    },
  };
}
