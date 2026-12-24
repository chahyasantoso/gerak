import type { DomNode } from "./drawing.ts";

/** Where the pointer is, in px from the top left of the view, and what it is. */
export interface DragPoint {
  readonly x: number;
  readonly y: number;
  readonly pointer: "mouse" | "touch" | "pen";
  /** Whether the browser or `stop` ended the drag, rather than the person letting go. */
  readonly cancelled: boolean;
}

/** What a drag moves: a hand from `createHand`, or the page's own functions. */
export interface DragTarget {
  grab?(at: DragPoint): void;
  /** `dx` and `dy` are the px the pointer has gone since `grab`. */
  move(dx: number, dy: number, at: DragPoint): void;
  drop?(at: DragPoint): void;
}

export interface DragOptions {
  /** The way it is pulled. A finger that swipes along it picks up at once, and one that swipes across it scrolls. */
  readonly axis?: "x" | "y";
  /** ms a finger rests before it picks up; default 200. 0 picks up at once, and then no swipe that starts on the
   * node scrolls the page. */
  readonly hold?: number;
}

/** An HTML or SVG node a pointer can drag. */
export type DragNode = DomNode & GlobalEventHandlers;

const HOLD = 200;
/** px a pointer moves before it is a pull and no longer a click. */
const PULL = 3;
/** px a finger may move and still be resting. */
const RESTING = 8;
/** ms with no word from a moving pointer after which it has stopped. */
const STOPPED = 40;
const CONTROLS = "input, textarea, select, [contenteditable]";
const BUTTON = 0;

/** What a pointer that is down turned out to do. */
type Intent = "waiting" | "pickUp" | "leave";

interface Pull {
  readonly id: number;
  readonly pointer: DragPoint["pointer"];
  /** When and where it went down. */
  readonly at: number;
  readonly downX: number;
  readonly downY: number;
  /** Where it was last heard of, and when. */
  x: number;
  y: number;
  heardAt: number;
  /** Where it was when it picked up, once it has. */
  held: { readonly x: number; readonly y: number } | undefined;
}

function pointerOf(event: PointerEvent): DragPoint["pointer"] {
  return event.pointerType === "touch" || event.pointerType === "pen" ? event.pointerType : "mouse";
}

/** The swipes the browser keeps for itself on the node; every other one reaches the page as pointer moves. */
function touchAction({ axis, hold }: DragOptions): string {
  if (axis === undefined) return hold === 0 ? "none" : "auto";
  switch (axis) {
    case "x":
      return "pan-y pinch-zoom";
    case "y":
      return "pan-x pinch-zoom";
  }
}

/** What the pull is by where it has gone and how long it has been down. */
function intentOf(pull: Pull, { axis, hold = HOLD }: DragOptions, now: number): Intent {
  const dx = Math.abs(pull.x - pull.downX);
  const dy = Math.abs(pull.y - pull.downY);
  const far = Math.hypot(dx, dy);
  if (pull.pointer === "mouse" || (axis === undefined && hold === 0))
    return far >= PULL ? "pickUp" : "waiting";
  if (far > RESTING) {
    const along = axis === "x" ? dx > dy : axis === "y" && dy > dx;
    return along ? "pickUp" : "leave";
  }
  return now - pull.at >= hold ? "pickUp" : "waiting";
}

/** Where a pull picks up: where its first px, which only showed that it is one, ended. */
function heldAt(pull: Pull): { readonly x: number; readonly y: number } {
  const dx = pull.x - pull.downX;
  const dy = pull.y - pull.downY;
  const share = Math.min(1, (pull.pointer === "mouse" ? PULL : RESTING) / Math.hypot(dx, dy));
  return { x: pull.downX + dx * share, y: pull.downY + dy * share };
}

/** Sets inline styles, and returns what puts back the ones that were there. */
function dress(node: DomNode, styles: Readonly<Record<string, string>>): () => void {
  const before = Object.keys(styles).map(
    (name) => [name, node.style.getPropertyValue(name)] as const,
  );
  for (const [name, value] of Object.entries(styles)) node.style.setProperty(name, value);
  return () => {
    for (const [name, value] of before)
      if (value === "") node.style.removeProperty(name);
      else node.style.setProperty(name, value);
  };
}

/** Lets a mouse, a finger or a pen drag `node`: `target` hears what is picked up, how far it goes and when it is let go.
 * A press that does not move stays a click. Returns a function that stops it. */
export function drag(node: DragNode, target: DragTarget, options: DragOptions = {}): () => void {
  const undress = dress(node, {
    "touch-action": touchAction(options),
    "user-select": "none",
    "-webkit-user-select": "none",
    "-webkit-touch-callout": "none",
  });
  let pull: Pull | undefined;
  /** Whether the press that just ended was a drag, so the click the browser makes of it is not one. */
  let dragged = false;

  const point = ({ x, y, pointer }: Pull, cancelled = false): DragPoint => ({
    x,
    y,
    pointer,
    cancelled,
  });

  const move = (current: Pull): void => {
    if (current.held === undefined) return;
    target.move(current.x - current.held.x, current.y - current.held.y, point(current));
  };

  const pickUp = (current: Pull): void => {
    current.held = heldAt(current);
    if (node.isConnected) node.setPointerCapture(current.id);
    target.grab?.({ ...point(current), ...current.held });
  };

  const decide = (current: Pull): void => {
    if (current.held !== undefined) return;
    switch (intentOf(current, options, performance.now())) {
      case "waiting":
        break;
      case "pickUp":
        pickUp(current);
        break;
      case "leave":
        forget();
        break;
    }
  };

  /** Looks at a finger that rests, which sends no events of its own. */
  const watch = (current: Pull): void => {
    requestAnimationFrame(() => {
      if (pull !== current || current.held !== undefined) return;
      decide(current);
      watch(current);
    });
  };

  const forget = (): void => {
    pull = undefined;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
  };

  const end = (current: Pull, cancelled: boolean): void => {
    forget();
    if (current.held === undefined) return;
    if (node.hasPointerCapture(current.id)) node.releasePointerCapture(current.id);
    dragged = !cancelled;
    target.drop?.(point(current, cancelled));
  };

  const follow = (event: PointerEvent): Pull | undefined => {
    if (pull === undefined || event.pointerId !== pull.id) return undefined;
    pull.x = event.clientX;
    pull.y = event.clientY;
    pull.heardAt = performance.now();
    return pull;
  };

  const onMove = (event: PointerEvent): void => {
    const current = follow(event);
    if (current === undefined) return;
    decide(current);
    move(current);
  };
  const onUp = (event: PointerEvent): void => {
    const last = pull && { ...pull };
    const current = follow(event);
    if (last === undefined || current === undefined) return;
    const moved = current.x !== last.x || current.y !== last.y;
    // Told once more where it is after a rest, which takes its speed; with none it leaves at the speed it had.
    if (moved || current.heardAt - last.heardAt > STOPPED) move(current);
    end(current, false);
  };
  const onCancel = (event: PointerEvent): void => {
    if (pull !== undefined && event.pointerId === pull.id) end(pull, true);
  };

  const onDown = (event: PointerEvent): void => {
    dragged = false;
    if (pull !== undefined || event.button !== BUTTON) return;
    if (event.target instanceof Element && event.target.closest(CONTROLS) !== null) return;
    const at = performance.now();
    pull = {
      id: event.pointerId,
      pointer: pointerOf(event),
      at,
      downX: event.clientX,
      downY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      heardAt: at,
      held: undefined,
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    if (pull.pointer !== "mouse") watch(pull);
  };
  /** Keeps the page still under a finger that holds the node. */
  const onTouchMove = (event: TouchEvent): void => {
    if (pull?.held !== undefined && event.cancelable) event.preventDefault();
  };
  const onContextMenu = (event: Event): void => {
    if (pull?.held !== undefined) event.preventDefault();
  };
  const onDragStart = (event: Event): void => event.preventDefault();
  const onClick = (event: MouseEvent): void => {
    // A click from the keyboard has no detail and is always meant.
    if (!dragged || event.detail === 0) return;
    dragged = false;
    event.preventDefault();
    event.stopPropagation();
  };

  node.addEventListener("pointerdown", onDown);
  node.addEventListener("touchmove", onTouchMove, { passive: false });
  node.addEventListener("contextmenu", onContextMenu);
  node.addEventListener("dragstart", onDragStart);
  node.addEventListener("click", onClick, { capture: true });

  return () => {
    if (pull !== undefined) end(pull, true);
    node.removeEventListener("pointerdown", onDown);
    node.removeEventListener("touchmove", onTouchMove);
    node.removeEventListener("contextmenu", onContextMenu);
    node.removeEventListener("dragstart", onDragStart);
    node.removeEventListener("click", onClick, { capture: true });
    undress();
  };
}
