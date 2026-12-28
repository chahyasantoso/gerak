import { describe, expect, it } from "vitest";
import { BOOT_OBSERVER, toBootDiagnostics, toFirstInput } from "../../src/tools/boot.ts";

describe("toBootDiagnostics: startup diagnostics normalization", () => {
  it("normalizes and rounds a complete payload", () => {
    const parsed = toBootDiagnostics({
      longTasks: { count: 2.4, maxMs: 123.46, blockingMs: 91.04 },
      transfer: {
        bytes: 4096.6,
        requests: 3.2,
        byType: { document: 800.4, script: 2048.6, img: 1247.5 },
        largest: [
          { url: "/app.js", type: "script", bytes: 2048.6 },
          { url: "/boot-asset.svg", type: "img", bytes: 1247.5 },
        ],
      },
      lcp: { ms: 184.66, element: "h1#hero" },
      nonComposited: [{ element: "div#pulse", property: "visibility", animation: "blink" }],
    });

    expect(parsed).toEqual({
      longTasks: { count: 2, maxMs: 123.5, blockingMs: 91 },
      transfer: {
        bytes: 4097,
        requests: 3,
        byType: { document: 800, script: 2049, img: 1248 },
        largest: [
          { url: "/app.js", type: "script", bytes: 2049 },
          { url: "/boot-asset.svg", type: "img", bytes: 1248 },
        ],
      },
      lcp: { ms: 184.7, element: "h1#hero" },
      nonComposited: [{ element: "div#pulse", property: "visibility", animation: "blink" }],
    });
  });

  it("defaults safely on missing or malformed inputs", () => {
    const expected = {
      longTasks: { count: 0, maxMs: 0, blockingMs: 0 },
      transfer: { bytes: 0, requests: 0, byType: {}, largest: [] },
      nonComposited: [],
    };
    expect(toBootDiagnostics(undefined)).toEqual(expected);
    expect(toBootDiagnostics(null)).toEqual(expected);
    expect(toBootDiagnostics("bad")).toEqual(expected);
    expect(toBootDiagnostics([])).toEqual(expected);
    expect(
      toBootDiagnostics({
        longTasks: "nope",
        transfer: 42,
        nonComposited: "nope",
      }),
    ).toEqual(expected);
    expect(BOOT_OBSERVER).toContain("__gerakReadBoot");
  });

  it("omits invalid or negative lcp values", () => {
    const cases: readonly unknown[] = [
      undefined,
      null,
      { ms: -1, element: "h1#hero" },
      { ms: Number.NaN, element: "h1#hero" },
      { ms: Number.POSITIVE_INFINITY, element: "h1#hero" },
      { ms: "100", element: "h1#hero" },
      { ms: 100, element: 123 },
      { ms: 100 },
    ];
    for (const lcp of cases) {
      const parsed = toBootDiagnostics({ lcp });
      expect("lcp" in parsed).toBe(false);
    }
  });

  it("filters non-finite and negative numbers and malformed list entries", () => {
    const parsed = toBootDiagnostics({
      longTasks: { count: -3, maxMs: Number.NaN, blockingMs: Number.POSITIVE_INFINITY },
      transfer: {
        bytes: Number.NEGATIVE_INFINITY,
        requests: -1,
        byType: {
          ok: 10,
          zero: 0,
          neg: -5,
          nan: Number.NaN,
          inf: Number.POSITIVE_INFINITY,
          str: "99",
        },
        largest: [
          null,
          { url: 1, type: "script", bytes: 100 },
          { url: "/neg", type: "script", bytes: -10 },
          { url: "/nan", type: "script", bytes: Number.NaN },
          { url: "/good", type: "img", bytes: 500 },
        ],
      },
      nonComposited: [
        null,
        { element: "div", property: "top" },
        { element: "div#a", property: 1, animation: "spin" },
        { element: "div#b", property: "visibility", animation: "blink" },
      ],
    });

    expect(parsed).toEqual({
      longTasks: { count: 0, maxMs: 0, blockingMs: 0 },
      transfer: {
        bytes: 0,
        requests: 0,
        byType: { ok: 10, zero: 0 },
        largest: [{ url: "/good", type: "img", bytes: 500 }],
      },
      nonComposited: [{ element: "div#b", property: "visibility", animation: "blink" }],
    });
  });

  it("caps largest at 5 and nonComposited at 20", () => {
    const largest = Array.from({ length: 8 }, (_, i) => ({
      url: `/file-${i}.js`,
      type: "script",
      bytes: 1000 - i,
    }));
    const nonComposited = Array.from({ length: 25 }, (_, i) => ({
      element: `div#n${i}`,
      property: "visibility",
      animation: `a${i}`,
    }));

    const parsed = toBootDiagnostics({
      transfer: { bytes: 8000, requests: 8, byType: { script: 8000 }, largest },
      nonComposited,
    });

    expect(parsed.transfer.largest).toHaveLength(5);
    expect(parsed.transfer.largest[0]?.url).toBe("/file-0.js");
    expect(parsed.transfer.largest[4]?.url).toBe("/file-4.js");
    expect(parsed.nonComposited).toHaveLength(20);
    expect(parsed.nonComposited[0]?.element).toBe("div#n0");
    expect(parsed.nonComposited[19]?.element).toBe("div#n19");
  });
});

describe("E132: toFirstInput", () => {
  it("rounds a payload, and defaults its malformed parts", () => {
    expect(
      toFirstInput({ idleMs: 512.34, longTasks: { count: 1, maxMs: 200.04, blockingMs: 150.04 } }),
    ).toEqual({
      idleMs: 512.3,
      cost: {
        longTasks: { count: 1, maxMs: 200, blockingMs: 150 },
        transfer: { bytes: 0, requests: 0, byType: {}, largest: [] },
      },
    });
  });

  it("is undefined when the page measured nothing", () => {
    expect(toFirstInput(undefined)).toBeUndefined();
    expect(toFirstInput(null)).toBeUndefined();
  });
});
