import { describe, expectTypeOf, it } from "vitest";
// @ts-expect-error E67: `Scroll` is no longer exported; the handle type is `ScrollValue`.
import type { Scroll } from "../../src/dom/index.ts";
import {
  createDomWriter,
  createWriterRouter,
  scrollValue,
  type DomWriter,
  type ScrollValue,
  type WriterRouter,
} from "../../src/dom/index.ts";
import { createThreeWriter, type ThreeWriter } from "../../src/three/index.ts";

describe("E67: ScrollValue", () => {
  it("is the handle type scrollValue returns", () => {
    expectTypeOf<ScrollValue>().toEqualTypeOf<ReturnType<typeof scrollValue>>();
  });
});

describe("E125: writer types", () => {
  it("exports WriterRouter, DomWriter and ThreeWriter matching factory return types", () => {
    expectTypeOf<WriterRouter<string>>().toEqualTypeOf<
      ReturnType<typeof createWriterRouter<string>>
    >();
    expectTypeOf<DomWriter>().toEqualTypeOf<ReturnType<typeof createDomWriter>>();
    expectTypeOf<ThreeWriter>().toEqualTypeOf<ReturnType<typeof createThreeWriter>>();
  });
});
