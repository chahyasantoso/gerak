import { describe, expect, it } from "vitest";
import type { Pose, Writer } from "../../src/core/index.ts";
import { composeWriters } from "../../src/dom/index.ts";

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
