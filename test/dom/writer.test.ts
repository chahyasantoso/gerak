import { describe, expect, it } from "vitest";
import {
  registerReader,
  type DetachOptions,
  type Pose,
  type Writer,
} from "../../src/core/index.ts";
import { READERS } from "../../src/core/reader.ts";
import {
  composeWriters,
  createWriterRouter,
  isDomNode,
  routeWriters,
} from "../../src/dom/index.ts";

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

describe("E125: createWriterRouter", () => {
  it("always exposes cut, flush and dispose and throws TypeError on unmatched write", () => {
    const router = createWriterRouter<string>();
    expect(typeof router.cut).toBe("function");
    expect(typeof router.flush).toBe("function");
    expect(typeof router.dispose).toBe("function");
    expect(() => router.write("missing", { x: 1 })).toThrow(TypeError);
    expect(() => router.write("missing", { x: 1 })).toThrow("gerak: no writer matched node");
    expect(() => router.cut?.("missing")).not.toThrow();
    expect(() => router.detach("missing")).not.toThrow();
    expect(() => router.flush?.()).not.toThrow();
  });

  it("routes in registration order, supports late addition, and forwards detach options", () => {
    const log: string[] = [];
    const checks: string[] = [];
    const router = createWriterRouter<string | number>();
    const first: Writer<string> = {
      write: (node, pose) => log.push(`first:write:${node}:${pose.x}`),
      cut: (node) => log.push(`first:cut:${node}`),
      detach: (node, options) => log.push(`first:detach:${node}:${String(options?.keep)}`),
    };
    const second: Writer<string | number> = {
      write: (node, pose) => log.push(`second:write:${node}:${pose.x}`),
      cut: (node) => log.push(`second:cut:${node}`),
      detach: (node, options) => log.push(`second:detach:${node}:${String(options?.keep)}`),
    };
    const noCut: Writer<number> = {
      write: (node) => log.push(`nocut:write:${node}`),
      detach: (node) => log.push(`nocut:detach:${node}`),
    };

    const isString = (node: string | number): node is string => {
      checks.push(`str:${String(node)}`);
      return typeof node === "string";
    };
    router.add(isString, first);
    router.add((node): node is number => typeof node === "number", noCut);
    router.add(() => true, second);

    router.write("card", { x: 10 });
    router.cut?.("card");
    router.detach("card", { keep: true });
    router.cut?.(7);
    router.write(7, { x: 20 });

    expect(log).toEqual([
      "first:write:card:10",
      "first:cut:card",
      "first:detach:card:true",
      "nocut:write:7",
    ]);
    expect(checks).toEqual(["str:card", "str:card", "str:card", "str:7", "str:7"]);
  });

  it("removes only the removed route without disposing its writer and is idempotent", () => {
    const log: string[] = [];
    const shared: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: () => {},
      flush: () => log.push("flush"),
      dispose: () => log.push("dispose"),
    };
    const router = createWriterRouter<string>();
    const removeA = router.add((node) => node.startsWith("a"), shared);
    router.add((node) => node.startsWith("b"), shared);

    removeA();
    removeA();
    expect(log).toEqual([]);
    expect(() => router.write("alpha", {})).toThrow(TypeError);
    router.write("beta", {});
    router.flush?.();
    expect(log).toEqual(["write:beta", "flush"]);
  });

  it("flushes and disposes each distinct registered writer once in registration order", () => {
    const log: string[] = [];
    const a: Writer<string> = {
      write: () => {},
      detach: () => {},
      flush: () => log.push("a:flush"),
      dispose: () => log.push("a:dispose"),
    };
    const b: Writer<string> = {
      write: () => {},
      detach: () => {},
      flush: () => log.push("b:flush"),
      dispose: () => log.push("b:dispose"),
    };
    const removed: Writer<string> = {
      write: () => {},
      detach: () => {},
      flush: () => log.push("removed:flush"),
      dispose: () => log.push("removed:dispose"),
    };
    const router = createWriterRouter<string>();
    router.add((node) => node === "1", a);
    const off = router.add((node) => node === "r", removed);
    router.add((node) => node === "2", b);
    router.add((node) => node === "3", a);
    off();

    router.flush?.();
    router.dispose?.();
    router.dispose?.();
    router.flush?.();
    router.cut?.("1");
    router.detach("1");

    expect(log).toEqual(["a:flush", "b:flush", "a:dispose", "b:dispose"]);
    expect(() => router.write("1", {})).toThrow("gerak: write after dispose");
    expect(() => router.add(() => true, a)).toThrow("gerak: add after dispose");
  });
});
