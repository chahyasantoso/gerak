import { describe, expectTypeOf, it } from "vitest";
// @ts-expect-error E67: `Scroll` is no longer exported; the handle type is `ScrollValue`.
import type { Scroll } from "../../src/dom/index.ts";
import { scrollValue, type ScrollValue } from "../../src/dom/index.ts";

describe("E67: ScrollValue", () => {
  it("is the handle type scrollValue returns", () => {
    expectTypeOf<ScrollValue>().toEqualTypeOf<ReturnType<typeof scrollValue>>();
  });
});
