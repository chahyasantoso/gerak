/** When the browser draws a node and holds the drawing in memory: as it decides (`auto`), at once and also at
 * opacity 0 (`ahead`), only within half a view of the screen (`near`), or never (`none`). */
export type Drawing = "auto" | "ahead" | "near" | "none";

/** Above 0, so the browser draws the node, and too faint to change a pixel. */
const UNSEEN_OPACITY = 0.001;
/** ms in which the browser draws a node that it only draws ahead. */
const DRAWS_WITHIN = 250;
const NEAR_MARGIN = "50%";

export type DomNode = Element & ElementCSSInlineStyle;

/** True when `node` is a DOM element with inline `style` (HTML or SVG). */
export function isDomNode(node: unknown): node is DomNode {
  return typeof Element !== "undefined" && node instanceof Element && "style" in node;
}

export interface Drawings {
  set(node: DomNode, drawing: Drawing): void;
  /** The opacity to write for a pose's `opacity`. */
  opacity(node: DomNode, opacity: number): number;
  dispose(): void;
}

/** The `will-change` that has the browser keep what it drew of `node` at opacity 0, beside what the page asks for. */
function keeping(node: DomNode): string {
  const asked = getComputedStyle(node).willChange;
  if (asked === "auto" || asked === "") return "opacity";
  return /\bopacity\b/.test(asked) ? asked : `${asked}, opacity`;
}

/** Draws `node` too faint to see, then calls `drawn`; returns a function that ends it and gives `will-change` back. */
function drawAhead(node: DomNode, drawn: () => void): () => void {
  const own = node.style.willChange;
  node.style.willChange = keeping(node);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A hidden tab draws nothing and runs no frame, so the time counts from the first frame.
  const frame = requestAnimationFrame(() => {
    timer = setTimeout(drawn, DRAWS_WITHIN);
  });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    node.style.willChange = own;
  };
}

function hide(node: DomNode, hidden: boolean): void {
  if (hidden) node.style.visibility = "hidden";
  else node.style.removeProperty("visibility");
}

/** Holds each node's `Drawing`, and owns the inline `visibility` and `will-change` of every node that was given one.
 * Calls `rewrite` when a node's written opacity is to be written again. */
export function createDrawings(rewrite: (node: DomNode) => void): Drawings {
  const drawings = new Map<DomNode, Drawing>();
  /** For each node drawn ahead, whether it still is being drawn, and what ends it. */
  const ahead = new Map<DomNode, { drawing: boolean; readonly end: () => void }>();
  let observer: IntersectionObserver | undefined;

  const observe = (node: DomNode): void => {
    if (observer === undefined) {
      const options = { root: document, rootMargin: NEAR_MARGIN, scrollMargin: NEAR_MARGIN };
      observer = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting, boundingClientRect: box } of entries) {
          if (!isDomNode(target) || drawings.get(target) !== "near") continue;
          // A node with no box says nothing about where its content is.
          hide(target, !isIntersecting && box.width > 0 && box.height > 0);
        }
      }, options);
    }
    observer.observe(node);
  };

  return {
    set: (node, drawing) => {
      const before = drawings.get(node) ?? "auto";
      if (before === drawing) return;
      if (before === "near") observer?.unobserve(node);
      ahead.get(node)?.end();
      ahead.delete(node);
      if (drawing === "auto") drawings.delete(node);
      else drawings.set(node, drawing);
      hide(node, drawing === "none");
      if (drawing === "near") observe(node);
      if (drawing === "ahead") {
        const end = drawAhead(node, () => {
          state.drawing = false;
          rewrite(node);
        });
        const state = { drawing: true, end };
        ahead.set(node, state);
      }
      rewrite(node);
    },
    opacity: (node, opacity) =>
      ahead.get(node)?.drawing === true ? Math.max(opacity, UNSEEN_OPACITY) : opacity,
    dispose: () => {
      observer?.disconnect();
      for (const { end } of ahead.values()) end();
      ahead.clear();
      for (const node of drawings.keys()) hide(node, false);
      drawings.clear();
    },
  };
}
