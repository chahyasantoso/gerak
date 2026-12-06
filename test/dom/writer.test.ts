import { describe, expect, it } from "vitest";
import {
  registerReader,
  type DetachOptions,
  type Pose,
  type Writer,
} from "../../src/core/index.ts";
import { READERS } from "../../src/core/reader.ts";
import { composeWriters, isDomNode, routeWriters } from "../../src/dom/index.ts";

describe("composeWriters", () => {
  it("forwards write and detach to each writer in order and omits flush when none define it", () => {
    const log: string[] = [];
    const first: Writer<string> = {
      write: (node, pose) => log.push(`1:write:${node}:${pose.x}`),
      detach: (node) => log.push(`1:detach:${node}`),
    };
    const second: Writer<string> = {
      write: (node, pose) => log.push(`2:write:${node}:${pose.x}`),
      detach: (node) => log.push(`2:detach:${node}`),
    };
    const composed = composeWriters(first, second);
    const pose: Pose = { x: 12 };

    composed.write("card", pose);
    composed.detach("card");

    expect(composed.flush).toBeUndefined();
    expect(log).toEqual(["1:write:card:12", "2:write:card:12", "1:detach:card", "2:detach:card"]);
  });

  it("defines flush and calls child flush hooks in order when any writer defines flush", () => {
    const log: string[] = [];
    const first: Writer<string> = {
      write: (node) => log.push(`1:write:${node}`),
      detach: (node) => log.push(`1:detach:${node}`),
      flush: () => log.push("1:flush"),
    };
    const middle: Writer<string> = {
      write: (node) => log.push(`2:write:${node}`),
      detach: (node) => log.push(`2:detach:${node}`),
    };
    const last: Writer<string> = {
      write: (node) => log.push(`3:write:${node}`),
      detach: (node) => log.push(`3:detach:${node}`),
      flush: () => log.push("3:flush"),
    };
    const composed = composeWriters(first, middle, last);

    composed.write("a", { x: 1 });
    composed.flush?.();
    composed.detach("a");

    expect(typeof composed.flush).toBe("function");
    expect(log).toEqual([
      "1:write:a",
      "2:write:a",
      "3:write:a",
      "1:flush",
      "3:flush",
      "1:detach:a",
      "2:detach:a",
      "3:detach:a",
    ]);
  });
});

describe("E37: routeWriters", () => {
  it("routes write and detach by predicate and flushes a then b", () => {
    const log: string[] = [];
    const strings: Writer<string> = {
      write: (node, pose) => log.push(`str:write:${node}:${pose.x}`),
      detach: (node) => log.push(`str:detach:${node}`),
      flush: () => log.push("str:flush"),
    };
    const numbers: Writer<number> = {
      write: (node, pose) => log.push(`num:write:${node}:${pose.x}`),
      detach: (node) => log.push(`num:detach:${node}`),
      flush: () => log.push("num:flush"),
    };
    const routed = routeWriters(
      (node: string | number): node is string => typeof node === "string",
      strings,
      numbers,
    );

    routed.write("card", { x: 10 });
    routed.write(42, { x: 20 });
    routed.flush?.();
    routed.detach("card");
    routed.detach(42);

    expect(typeof routed.flush).toBe("function");
    expect(log).toEqual([
      "str:write:card:10",
      "num:write:42:20",
      "str:flush",
      "num:flush",
      "str:detach:card",
      "num:detach:42",
    ]);
  });

  it("omits flush when neither writer defines it", () => {
    const a: Writer<string> = { write: () => {}, detach: () => {} };
    const b: Writer<number> = { write: () => {}, detach: () => {} };
    const routed = routeWriters(
      (node: string | number): node is string => typeof node === "string",
      a,
      b,
    );
    expect(routed.flush).toBeUndefined();
  });

  it("isDomNode rejects non-DOM values in Node", () => {
    expect(isDomNode(null)).toBe(false);
    expect(isDomNode(undefined)).toBe(false);
    expect(isDomNode("div")).toBe(false);
    expect(isDomNode({ style: {} })).toBe(false);
  });

  it("E78: composeWriters forwards cut to each inner writer and routeWriters forwards it to the routed one", () => {
    const log: string[] = [];
    const a: Writer<string> = {
      write: () => {},
      cut: (node) => log.push(`a:cut:${node}`),
      detach: () => {},
    };
    const b: Writer<string> = {
      write: () => {},
      detach: () => {},
    };
    const c: Writer<string> = {
      write: () => {},
      cut: (node) => log.push(`c:cut:${node}`),
      detach: () => {},
    };
    const composed = composeWriters(a, b, c);
    composed.cut?.("card");
    expect(log).toEqual(["a:cut:card", "c:cut:card"]);

    log.length = 0;
    const nums: Writer<number> = {
      write: () => {},
      cut: (node) => log.push(`num:cut:${node}`),
      detach: () => {},
    };
    const routed = routeWriters(
      (node: string | number): node is string => typeof node === "string",
      a,
      nums,
    );
    routed.cut?.("card");
    routed.cut?.(7);
    expect(log).toEqual(["a:cut:card", "num:cut:7"]);
  });
});

describe("E83/E84: detach options, dispose and registerReader removal", () => {
  it("composeWriters forwards detach options, disposes each distinct writer once, and throws on write after dispose", () => {
    const detached: Array<[string, string, DetachOptions | undefined]> = [];
    const disposed: string[] = [];
    const a: Writer<string> = {
      write: () => {},
      detach: (node, options) => detached.push(["a", node, options]),
      dispose: () => disposed.push("a"),
    };
    const b: Writer<string> = {
      write: () => {},
      detach: (node, options) => detached.push(["b", node, options]),
    };
    const c: Writer<string> = {
      write: () => {},
      detach: (node, options) => detached.push(["c", node, options]),
      dispose: () => disposed.push("c"),
    };

    const noDispose = composeWriters(b);
    expect(noDispose.dispose).toBeUndefined();

    const composed = composeWriters(a, b, a, c);
    composed.detach("n1", { keep: true });
    composed.detach("n2");
    expect(detached).toEqual([
      ["a", "n1", { keep: true }],
      ["b", "n1", { keep: true }],
      ["a", "n1", { keep: true }],
      ["c", "n1", { keep: true }],
      ["a", "n2", undefined],
      ["b", "n2", undefined],
      ["a", "n2", undefined],
      ["c", "n2", undefined],
    ]);

    expect(typeof composed.dispose).toBe("function");
    composed.dispose?.();
    composed.dispose?.();
    expect(disposed).toEqual(["a", "c"]);
    expect(() => composed.write("n1", { x: 1 })).toThrow("gerak: write after dispose");
  });

  it("routeWriters forwards detach options, disposes each distinct writer once, and throws on write after dispose", () => {
    const detached: Array<[string, string | number, DetachOptions | undefined]> = [];
    const disposed: string[] = [];
    const a: Writer<string> = {
      write: () => {},
      detach: (node, options) => detached.push(["a", node, options]),
      dispose: () => disposed.push("a"),
    };
    const b: Writer<number> = {
      write: () => {},
      detach: (node, options) => detached.push(["b", node, options]),
      dispose: () => disposed.push("b"),
    };
    const plainA: Writer<string> = { write: () => {}, detach: () => {} };
    const plainB: Writer<number> = { write: () => {}, detach: () => {} };

    const noDispose = routeWriters(
      (node: string | number): node is string => typeof node === "string",
      plainA,
      plainB,
    );
    expect(noDispose.dispose).toBeUndefined();

    const routed = routeWriters(
      (node: string | number): node is string => typeof node === "string",
      a,
      b,
    );
    routed.detach("card", { keep: true });
    routed.detach(42);
    expect(detached).toEqual([
      ["a", "card", { keep: true }],
      ["b", 42, undefined],
    ]);

    expect(typeof routed.dispose).toBe("function");
    routed.dispose?.();
    routed.dispose?.();
    expect(disposed).toEqual(["a", "b"]);
    expect(() => routed.write("card", { x: 1 })).toThrow("gerak: write after dispose");

    disposed.length = 0;
    const same: Writer<string | number> = {
      write: () => {},
      detach: () => {},
      dispose: () => disposed.push("same"),
    };
    const routedSame = routeWriters(
      (node: string | number): node is string => typeof node === "string",
      same,
      same,
    );
    routedSame.dispose?.();
    expect(disposed).toEqual(["same"]);
  });

  it("registerReader returns a removal function that removes only its own entry and is idempotent", () => {
    const hadBefore = Reflect.has(globalThis, READERS);
    const prev: unknown = Reflect.get(globalThis, READERS);
    const prevList = Array.isArray(prev) ? [...prev] : undefined;
    try {
      Reflect.deleteProperty(globalThis, READERS);
      const r1 = () => ({});
      const r2 = () => ({});
      const remove1 = registerReader(r1);
      const remove2 = registerReader(r2);
      const raw: unknown = Reflect.get(globalThis, READERS);
      expect(Array.isArray(raw)).toBe(true);
      if (!Array.isArray(raw)) return;
      const reads = () =>
        raw.map((e: unknown) =>
          typeof e === "object" && e !== null ? Reflect.get(e, "read") : null,
        );
      expect(reads()).toEqual([r1, r2]);

      remove1();
      expect(reads()).toEqual([r2]);

      remove1();
      expect(reads()).toEqual([r2]);

      remove2();
      expect(raw).toEqual([]);
    } finally {
      if (hadBefore) Reflect.set(globalThis, READERS, prevList);
      else Reflect.deleteProperty(globalThis, READERS);
    }
  });
});
