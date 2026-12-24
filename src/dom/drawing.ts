/** When the browser draws a node and holds the drawing in memory: as it decides (`auto`), also at
 * opacity 0 (`ahead`), only within half a view of the screen (`near`), or never (`none`). */
export type Drawing = "auto" | "ahead" | "near" | "none";

/** Above 0, so the browser draws the node, and too faint to change a pixel. */
const UNSEEN_OPACITY = 0.001;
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

function hide(node: DomNode, hidden: boolean): void {
  if (hidden) node.style.visibility = "hidden";
  else node.style.removeProperty("visibility");
}

/** Holds each node's `Drawing`, and owns the inline `visibility` of every node that was given one. */
export function createDrawings(): Drawings {
  const drawings = new Map<DomNode, Drawing>();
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
      if (drawing === "auto") drawings.delete(node);
      else drawings.set(node, drawing);
      hide(node, drawing === "none");
      if (drawing === "near") observe(node);
    },
    opacity: (node, opacity) =>
      drawings.get(node) === "ahead" ? Math.max(opacity, UNSEEN_OPACITY) : opacity,
    dispose: () => {
      observer?.disconnect();
      for (const node of drawings.keys()) hide(node, false);
      drawings.clear();
    },
  };
}
