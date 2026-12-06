import { describe, expect, it } from "vitest";
import type { Pose, Writer } from "../../src/core/index.ts";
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
