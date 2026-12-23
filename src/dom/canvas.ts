import { HIDDEN_OPACITY } from "../core/reader.ts";
import { registerReader, type Pose, type ReaderEntry, type Writer } from "../core/index.ts";
import { clamp } from "../moves/math/numbers.ts";

export interface CanvasWriterOptions<N extends object> {
  readonly canvas: HTMLCanvasElement;
  readonly draw: (context: CanvasRenderingContext2D, node: N, pose: Pose) => void;
  /** The node's drawn size at scale 1, in CSS px, centred on its pose; readers use it for its box. */
  readonly size?: (node: N) => { readonly width: number; readonly height: number };
}

export type CanvasWriter<N> = Writer<N> & {
  redraw(): void;
};

interface Entry<N> {
  readonly node: N;
  pose: Pose;
  readonly order: number;
}

/** A particle's own string `name` field, or `""` when it has none. */
export function particleName(node: object): string {
  const name: unknown = Reflect.get(node, "name");
  return typeof name === "string" ? name : "";
}

/** The axis-aligned size of a `width` by `height` box turned by `degrees`. */
export function turnedSize(
  width: number,
  height: number,
  degrees: number,
): { readonly width: number; readonly height: number } {
  const turn = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(turn));
  const sin = Math.abs(Math.sin(turn));
  return { width: width * cos + height * sin, height: width * sin + height * cos };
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
  const kept = new Map<N, number>();
  let cuts = new WeakMap<N, number>();
  let nextOrder = 0;
  let dirty = false;
  let disposed = false;
  /** The canvas's CSS width as last measured; undefined until the first drawing. */
  let cssWidth: number | undefined;

  const readEntry = (entry: Entry<N>, rect: DOMRect, shown: boolean): ReaderEntry => {
    const { pose } = entry;
    const k = canvas.clientWidth === 0 ? 1 : rect.width / canvas.clientWidth;
    const scale = finiteOr(pose.scale, 1);
    const own = options.size?.(entry.node) ?? { width: 0, height: 0 };
    const drawn = turnedSize(
      Math.abs(own.width * scale * finiteOr(pose.scaleX, 1)) * k,
      Math.abs(own.height * scale * finiteOr(pose.scaleY, 1)) * k,
      finiteOr(pose.rotate, 0),
    );
    const opacity = clamp(finiteOr(pose.opacity, 1), 0, 1);
    return {
      x: rect.left + finiteOr(pose.x, 0) * k,
      y: rect.top + finiteOr(pose.y, 0) * k,
      width: drawn.width,
      height: drawn.height,
      opacity,
      hidden: !shown || opacity < HIDDEN_OPACITY,
      pose: { ...pose },
      surface: canvas,
      cuts: cuts.get(entry.node) ?? 0,
    };
  };
  const canvasShown = (rect: DOMRect): boolean =>
    rect.width > 0 && rect.height > 0 && canvas.checkVisibility({ visibilityProperty: true });
  const unregister = registerReader(
    (names) => {
      const wanted = new Set(names);
      const out: Record<string, ReaderEntry> = {};
      const rect = canvas.getBoundingClientRect();
      const shown = canvasShown(rect);
      for (const entry of entries.values()) {
        const name = particleName(entry.node);
        if (name === "" || !wanted.has(name)) continue;
        out[`${name}#${entry.order}`] = readEntry(entry, rect, shown);
      }
      return out;
    },
    (node) => {
      for (const entry of entries.values()) {
        if (entry.node !== node) continue;
        const rect = canvas.getBoundingClientRect();
        return readEntry(entry, rect, canvasShown(rect));
      }
      return undefined;
    },
  );

  const render = (): void => {
    dirty = false;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    cssWidth ??= canvas.clientWidth;
    const ratio = cssWidth === 0 ? 1 : canvas.width / cssWidth;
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

  /** Draws again at the canvas's new CSS width, before the browser paints it. */
  const observer = new ResizeObserver(() => {
    if (cssWidth === undefined || cssWidth === canvas.clientWidth) return;
    cssWidth = undefined;
    render();
  });
  observer.observe(canvas);

  return {
    write: (node, pose) => {
      if (disposed) throw new Error("gerak: write after dispose");
      const existing = entries.get(node);
      if (existing !== undefined) {
        existing.pose = { ...pose };
      } else {
        const savedOrder = kept.get(node);
        if (savedOrder !== undefined) {
          kept.delete(node);
          entries.set(node, { node, pose: { ...pose }, order: savedOrder });
        } else {
          entries.set(node, { node, pose: { ...pose }, order: nextOrder });
          nextOrder += 1;
        }
      }
      dirty = true;
    },

    cut: (node) => {
      if (disposed) return;
      cuts.set(node, (cuts.get(node) ?? 0) + 1);
    },

    detach: (node, detachOptions) => {
      if (disposed) return;
      if (detachOptions?.keep) {
        const existing = entries.get(node);
        if (existing !== undefined) {
          entries.delete(node);
          kept.set(node, existing.order);
          dirty = true;
        }
        return;
      }
      kept.delete(node);
      if (entries.delete(node)) dirty = true;
    },

    flush: () => {
      if (disposed || !dirty) return;
      render();
    },

    redraw: () => {
      if (disposed) return;
      cssWidth = undefined;
      render();
    },

    dispose: () => {
      if (disposed) return;
      entries.clear();
      kept.clear();
      unregister();
      observer.disconnect();
      cuts = new WeakMap();
      disposed = true;
    },
  };
}
