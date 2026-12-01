import { describe, expect, it } from "vitest";
import { createEngine, createManualClock, type Writer } from "../../src/core/index.ts";
import { slide } from "./fixtures.ts";

describe("E17: Writer.flush runs at most once per dirty tick after all writes and detaches", () => {
  it("flushes once on the first tick after synchronous element rest writes", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const flushes: number[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
      flush: () => {
        log.push("flush");
        flushes.push(clock.now());
      },
    };
    const engine = createEngine({ clock, writer });
    engine.element("a", { x: 0 });
    engine.element("b", { x: 0 });
    engine.element("c", { x: 0 });

    expect(log).toEqual(["write:a", "write:b", "write:c"]);
    expect(flushes).toEqual([]);

    clock.step(16);
    expect(log).toEqual(["write:a", "write:b", "write:c", "flush"]);
    expect(flushes).toEqual([16]);

    clock.step(16);
    expect(flushes).toEqual([16]);
  });

  it("calls flush once per tick after all moving elements have been written", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
      flush: () => log.push("flush"),
    };
    const engine = createEngine({ clock, writer });
    const a = engine.element("a", { x: 0 });
    const b = engine.element("b", { x: 0 });
    const c = engine.element("c", { x: 0 });
    clock.step(16);
    log.length = 0;

    a.run(slide, { to: { x: 20 }, ms: 100 });
    b.run(slide, { to: { x: 40 }, ms: 100 });
    c.run(slide, { to: { x: 60 }, ms: 100 });
    clock.step(16);

    expect(log).toEqual(["write:a", "write:b", "write:c", "flush"]);
  });

  it("skips flush on ticks where nothing was written or detached", () => {
    const clock = createManualClock(0);
    let flushes = 0;
    const writer: Writer<string> = {
      write: () => {},
      detach: () => {},
      flush: () => {
        flushes += 1;
      },
    };
    const engine = createEngine({ clock, writer });
    const v = engine.value(0);
    const el = engine.element("a", { x: 0 });
    el.run((t) => ({ x: t }), {}, { time: v });
    clock.step(16);
    expect(flushes).toBe(1);

    v.set(0);
    clock.step(16);
    expect(flushes).toBe(1);

    el.lane("extra", { mode: "add" });
    clock.step(16);
    expect(flushes).toBe(1);
  });

  it("runs detach before flush on remove without exit", () => {
    const clock = createManualClock(0);
    const log: string[] = [];
    const writer: Writer<string> = {
      write: (node) => log.push(`write:${node}`),
      detach: (node) => log.push(`detach:${node}`),
      flush: () => log.push("flush"),
    };
    const engine = createEngine({ clock, writer });
    const el = engine.element("a", { x: 0 });
    clock.step(16);
    log.length = 0;

    el.remove();
    clock.step(16);

    expect(log).toEqual(["detach:a", "flush"]);
  });

  it("works cleanly with a writer that omits flush", () => {
    const clock = createManualClock(0);
    const writes: string[] = [];
    const writer: Writer<string> = {
      write: (node) => writes.push(node),
      detach: () => {},
    };
    const engine = createEngine({ clock, writer });
    const el = engine.element("a", { x: 0 });
    el.run(slide, { to: { x: 10 }, ms: 40 });
    clock.step(20);
    el.remove();
    clock.step(20);

    expect(writes.length).toBeGreaterThanOrEqual(2);
  });
});
