import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ready } from "../../src/dom/index.ts";

describe("E25: ready() registers readiness promises on window.__gerakReady", () => {
  const hadWindow = "window" in globalThis;
  const originalWindow: unknown = Reflect.get(globalThis, "window");

  beforeEach(() => {
    Reflect.set(globalThis, "window", {});
  });

  afterEach(() => {
    if (hadWindow) {
      Reflect.set(globalThis, "window", originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  });

  it("creates window.__gerakReady when missing and appends promises in order", () => {
    const first = Promise.resolve("a");
    const second = Promise.resolve("b");

    ready(first);
    ready(second);

    expect(window.__gerakReady).toEqual([first, second]);
  });

  it("appends to an existing window.__gerakReady array without replacing it", () => {
    const existing = Promise.resolve("existing");
    const added = Promise.resolve("added");
    const list: Promise<unknown>[] = [existing];
    window.__gerakReady = list;

    ready(added);

    expect(window.__gerakReady).toBe(list);
    expect(window.__gerakReady).toEqual([existing, added]);
  });
});
