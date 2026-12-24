import type { Page } from "playwright-core";

export type PointerKind = "mouse" | "touch";

/** A pointer a tool moves over the page; the page gets the events a person's own would give it. */
export interface Pointer {
  down(x: number, y: number): Promise<void>;
  move(x: number, y: number): Promise<void>;
  up(): Promise<void>;
}

function mouseOf(page: Page): Pointer {
  return {
    down: async (x, y) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
    },
    move: (x, y) => page.mouse.move(x, y),
    up: () => page.mouse.up(),
  };
}

/** One finger, through the browser's own input: playwright has a tap and no drag. */
async function fingerOf(page: Page): Promise<Pointer> {
  const session = await page.context().newCDPSession(page);
  return {
    down: async (x, y) => {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
    },
    move: async (x, y) => {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y }],
      });
    },
    up: async () => {
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await session.detach();
    },
  };
}

export async function pointerOf(page: Page, kind: PointerKind): Promise<Pointer> {
  switch (kind) {
    case "mouse":
      return mouseOf(page);
    case "touch":
      return fingerOf(page);
  }
}
