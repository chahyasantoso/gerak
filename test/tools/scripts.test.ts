import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseScript } from "../../src/tools/index.ts";
import { followOf } from "../../src/tools/page.ts";

const JAR_CLICKS = fileURLToPath(new URL("../../examples/jar/clicks.json", import.meta.url));

describe("E26: parseScript reads click tuples and step objects into Step", () => {
  it("parses click tuples, click/hover/scroll objects, and defaults", () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            ["#a", 50],
            { click: "#b" },
            { click: "#c", after: 120 },
            { hover: "#d" },
            { hover: "#e", after: 80 },
            { scroll: 1 },
            { scroll: 0.5, after: 40, ms: 600 },
            { scroll: 0, ms: 0 },
          ],
        ],
      }),
    );

    expect(script.bursts).toEqual([
      [
        { kind: "click", selector: "#a", after: 50 },
        { kind: "click", selector: "#b", after: 0 },
        { kind: "click", selector: "#c", after: 120 },
        { kind: "hover", selector: "#d", after: 0 },
        { kind: "hover", selector: "#e", after: 80 },
        { kind: "scroll", to: 1, after: 0, ms: 1000 },
        { kind: "scroll", to: 0.5, after: 40, ms: 600 },
        { kind: "scroll", to: 0, after: 0, ms: 0 },
      ],
    ]);
  });

  it("keeps examples/jar/clicks.json valid", async () => {
    const raw = await readFile(JAR_CLICKS, "utf8");
    const script = parseScript(raw);

    expect(script.track).toBe("[data-cookie]");
    expect(script.bursts.length).toBeGreaterThan(0);
    expect(script.bursts[0]?.[0]).toEqual({ kind: "click", selector: "#add", after: 0 });
  });

  it("rejects malformed steps and out-of-range scroll shares", () => {
    const badSteps: unknown[] = [
      {},
      { click: "#a", hover: "#b" },
      { scroll: -0.1 },
      { scroll: 1.1 },
      { scroll: 0.5, ms: -10 },
      { scroll: 0.5, axis: "z" },
      { scroll: 0.5, axis: 1 },
      { click: "#a", after: -1 },
      { hover: 123 },
    ];
    for (const step of badSteps) {
      expect(() =>
        parseScript(JSON.stringify({ track: "[data-x]", name: "data-x", bursts: [[step]] })),
      ).toThrow(TypeError);
    }
  });

  it("accepts three alone, and refuses neither or track without name", () => {
    const script = parseScript(JSON.stringify({ three: ["cube"], bursts: [[["#go", 0]]] }));
    expect(script.three).toEqual(["cube"]);
    expect(script.track).toBeUndefined();
    expect(script.name).toBeUndefined();

    expect(() => parseScript(JSON.stringify({ bursts: [[["#go", 0]]] }))).toThrow(TypeError);
    expect(() =>
      parseScript(JSON.stringify({ track: "[data-x]", bursts: [[["#go", 0]]] })),
    ).toThrow(TypeError);
    expect(() => parseScript(JSON.stringify({ three: [], bursts: [[["#go", 0]]] }))).toThrow(
      TypeError,
    );
    expect(() => parseScript(JSON.stringify({ three: [""], bursts: [[["#go", 0]]] }))).toThrow(
      TypeError,
    );
  });

  it("parses probe and frame steps, refuses empty or repeated labels per kind, allows same label across kinds", () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [{ probe: "a" }, { frame: "a", after: 50 }],
          [{ probe: "b", after: 100 }, { frame: "b" }],
        ],
      }),
    );
    expect(script.bursts).toEqual([
      [
        { kind: "probe", label: "a", after: 0 },
        { kind: "frame", label: "a", after: 50 },
      ],
      [
        { kind: "probe", label: "b", after: 100 },
        { kind: "frame", label: "b", after: 0 },
      ],
    ]);

    const bad: unknown[] = [
      [[{ probe: "" }]],
      [[{ frame: "" }]],
      [[{ probe: 42 }]],
      [[{ probe: "a", frame: "a" }]],
      [[{ probe: "a" }, { probe: "a" }]],
      [[{ probe: "a" }], [{ probe: "a" }]],
      [[{ frame: "a" }], [{ frame: "a" }]],
    ];
    for (const bursts of bad) {
      expect(() =>
        parseScript(JSON.stringify({ track: "[data-item]", name: "data-item", bursts })),
      ).toThrow(TypeError);
    }
  });
});

describe("E57: a script follows names with `follow`, and `three` is its alias", () => {
  it("followOf merges `three` into `follow` once each; parseScript keeps both as given", () => {
    const script = parseScript(
      JSON.stringify({ follow: ["card", "orb"], three: ["orb", "cube"], bursts: [[]] }),
    );
    expect(script.follow).toEqual(["card", "orb"]);
    expect(script.three).toEqual(["orb", "cube"]);
    expect(followOf(script)).toEqual(["card", "orb", "cube"]);
    expect(followOf({ three: ["cube"], bursts: [] })).toEqual(["cube"]);
    expect(() => parseScript(JSON.stringify({ follow: [""], bursts: [[]] }))).toThrow(TypeError);
    expect(() => parseScript(JSON.stringify({ follow: [], bursts: [[]] }))).toThrow(TypeError);
  });
});

describe("E71: a script's `stall` is a positive finite number of ms", () => {
  it("reads stall and refuses zero, negative and non-numbers", () => {
    const base = { follow: ["a"], bursts: [[]] };
    expect(parseScript(JSON.stringify({ ...base, stall: 2500 })).stall).toBe(2500);
    expect(parseScript(JSON.stringify(base)).stall).toBeUndefined();
    for (const stall of [0, -1, "10", null])
      expect(() => parseScript(JSON.stringify({ ...base, stall }))).toThrow(TypeError);
  });
});
