import { describe, expect, it } from "vitest";
import type { Call } from "../../src/core/index.ts";
import { bench, type Node } from "./bench.ts";
import { fade, glide, hold } from "./fixtures.ts";

describe("onCall: the engine emits every call once, stamped with its clock time", () => {
  it("emits each call with its ids, its time and `at` as given", () => {
    const b = bench();
    const calls: Call<Node>[] = [];
    const stop = b.engine.onCall((call) => calls.push(call));
    const node: Node = { name: "card" };
    b.clock.to(5);
    const v = b.engine.value(2);
    const el = b.engine.element(node, { x: 0 });
    el.lane("walk", { mode: "replace", order: 1, weight: v });
    b.clock.to(9);
    const run = el.run(glide, { to: { x: 10 } }, { lane: "walk", at: 3 });
    run.change({ to: { x: 20 } });
    v.set(0.5);
    el.release("walk", { ms: 50 });
    run.stop();
    el.remove(fade, { ms: 10 });
    stop();
    el.run(hold, { pose: { x: 1 } });

    expect(calls.map((call) => [call.kind, call.time])).toEqual([
      ["value", 5],
      ["element", 5],
      ["lane", 5],
      ["run", 9],
      ["change", 9],
      ["set", 9],
      ["release", 9],
      ["stop", 9],
      ["remove", 9],
    ]);
    const [value, element, lane, started, changed] = calls;
    expect(value).toMatchObject({ kind: "value", initial: 2 });
    expect(element).toMatchObject({ kind: "element", node, rest: { x: 0 } });
    expect(lane).toMatchObject({
      kind: "lane",
      element: element?.kind === "element" ? element.element : -1,
      weight: { kind: "value", value: value?.kind === "value" ? value.value : -1 },
    });
    expect(started).toMatchObject({ kind: "run", lane: "walk", at: 3, value: undefined });
    expect(changed).toMatchObject({
      kind: "change",
      run: started?.kind === "run" ? started.run : -1,
      params: { to: { x: 20 } },
    });
  });

  it("hands a replayer the move and params a run was made with", () => {
    const b = bench();
    const calls: Call<Node>[] = [];
    b.engine.onCall((call) => calls.push(call));
    const params = { to: { x: 10 } };
    b.engine.element({ name: "card" }, { x: 0 }).run(glide, params);
    const started = calls.find((call) => call.kind === "run");

    expect(started?.kind).toBe("run");
    if (started?.kind !== "run") return;
    expect(started.bound((move, given) => [move, given])).toEqual([glide, params]);
  });

  it("emits release `at` as undefined when omitted and as the given number when provided", () => {
    const b = bench();
    const calls: Call<Node>[] = [];
    b.engine.onCall((call) => calls.push(call));
    const el = b.engine.element({ name: "card" }, { x: 0 });
    el.lane("walk", { mode: "replace", order: 1 });
    el.release("walk", { ms: 50 });
    el.release("walk", { ms: 80, at: 12 });

    const releases = calls.filter((call) => call.kind === "release");
    expect(releases).toHaveLength(2);
    expect(releases[0]).toMatchObject({ kind: "release", name: "walk", ms: 50, at: undefined });
    expect(releases[1]).toMatchObject({ kind: "release", name: "walk", ms: 80, at: 12 });
  });
});
