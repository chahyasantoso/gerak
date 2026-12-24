import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Pose } from "../../src/core/index.ts";
import { checkMotion, type MotionReport, parseMotionScript } from "../../src/tools/index.ts";
import { jumpsIn } from "../../src/tools/jumps.ts";
import { buildMotionJumpSteps } from "../../src/tools/motion-findings.ts";

const run = (name: string, script: unknown): Promise<MotionReport> =>
  checkMotion(resolve("test/tools/motion", name), parseMotionScript(JSON.stringify(script)));

describe("parseMotionScript", () => {
  it("parses valid scripts with defaults and rejects invalid ones with TypeError", () => {
    const parsed = parseMotionScript(
      JSON.stringify({
        bursts: [
          [
            { call: "go" },
            { sweep: "scroll", from: 0, to: 100, ms: 500 },
            { probe: "mid", after: 50 },
          ],
        ],
        limits: { box: { position: 10, steps: ["z"] } },
      }),
    );
    expect(parsed.settle).toBe(3000);
    expect(parsed.bursts[0]).toHaveLength(3);
    expect(() => parseMotionScript("{")).toThrow(TypeError);
    expect(() => parseMotionScript(JSON.stringify({ bursts: [[{}]] }))).toThrow(TypeError);
    expect(() =>
      parseMotionScript(JSON.stringify({ bursts: [[{ call: "a", probe: "b" }]] })),
    ).toThrow(TypeError);
    expect(() =>
      parseMotionScript(JSON.stringify({ bursts: [], limits: { box: { steps: [1] } } })),
    ).toThrow(TypeError);
  });
});

describe("E51: manual clock, collecting writer, probes and node naming", () => {
  it("matches closed-form poses at a probe and numbers repeated node names", async () => {
    const report = await run("closed-form.mjs", {
      bursts: [[{ call: "go" }, { probe: "halfway", after: 500 }]],
    });
    expect(report.clean).toBe(true);
    expect(report.probes["halfway"]?.["box"]?.["x"]).toBeCloseTo(50, 6);
    expect(report.probes["halfway"]?.["box#2"]?.["x"]).toBe(10);
  });
});

describe("E52: slow reference vs overlapping pass (settledOff)", () => {
  it("is clean when slots are assigned by click order and settledOff when assigned on landing", async () => {
    const script = {
      bursts: [
        [
          { call: "add", args: [400] },
          { call: "add", args: [100], after: 50 },
        ],
      ],
    };
    const clean = await run("slot-clean.mjs", script);
    expect(clean.clean).toBe(true);
    expect(clean.settledOff).toEqual([]);

    const broken = await run("slot-landing.mjs", script);
    expect(broken.clean).toBe(false);
    expect(broken.settledOff.length).toBeGreaterThan(0);
  });
});

describe("E53: frame-rate independence and fresh module import per pass", () => {
  it("reports Math.random(), performance.now(), and frame-counting modules", async () => {
    const script = { bursts: [[{ call: "go" }]] };

    const randomReport = await run("random-bug.mjs", script);
    expect(randomReport.clean).toBe(false);
    expect(randomReport.frameRate.length).toBeGreaterThan(0);

    const perfReport = await run("perf-now-bug.mjs", script);
    expect(perfReport.clean).toBe(false);
    expect(perfReport.frameRate.length).toBeGreaterThan(0);

    const counterReport = await run("frame-counter-bug.mjs", script);
    expect(counterReport.clean).toBe(false);
    expect(counterReport.frameRate.length).toBeGreaterThan(0);
  });

  it("imports the module fresh for each pass so top-level state does not carry over", async () => {
    const report = await run("top-level-state.mjs", {
      bursts: [[{ probe: "start" }]],
    });
    expect(report.clean).toBe(true);
    expect(report.probes["start"]?.["box"]?.["x"]).toBe(100);
  });
});

describe("E54: browser globals, throwing inputs, missing inputs/limits, and settle cap", () => {
  it("reports a browser global ReferenceError with a clear message", async () => {
    const report = await run("browser-global.mjs", { bursts: [[]] });
    expect(report.clean).toBe(false);
    expect(report.errors).toContain(
      "browser-global.mjs reads `document`, a browser global: keep the page out of the motion module",
    );
  });

  it("reports an input that throws and an unknown input name", async () => {
    const report = await run("throwing-input.mjs", {
      bursts: [[{ call: "boom" }, { call: "missing" }]],
      limits: { ghost: { position: 5 } },
    });
    expect(report.clean).toBe(false);
    expect(report.errors.some((line) => line.includes("kaboom"))).toBe(true);
    expect(report.errors.some((line) => line.includes("missing"))).toBe(true);
  });

  it("caps waits at settle for endless motion and reports stillMoving without failing clean", async () => {
    const report = await run("endless.mjs", {
      bursts: [[{ call: "start" }]],
      settle: 200,
    });
    expect(report.clean).toBe(true);
    expect(report.stillMoving).toContain("box");
  });

  it("does not compare an element still moving at a burst's end between the passes", async () => {
    const report = await run("endless.mjs", {
      bursts: [[{ call: "start" }, { call: "nudge", after: 50 }]],
      settle: 200,
    });
    expect(report.settledOff).toEqual([]);
    expect(report.stillMoving).toContain("box");
  });
});

describe("E56: hidden snaps, declared steps, and 3D turn wrapping", () => {
  it("ignores hidden snaps, flags visible snaps, and respects declared steps", async () => {
    const hidden = await run("snaps.mjs", {
      bursts: [[{ call: "hiddenSnap", after: 50 }]],
    });
    expect(hidden.jumps).toEqual([]);

    const visible = await run("snaps.mjs", {
      bursts: [[{ call: "visibleSnap", after: 50 }]],
    });
    expect(visible.clean).toBe(false);
    expect(visible.jumps.some((line) => line.startsWith("visible position jumps"))).toBe(true);

    const stepped = await run("snaps.mjs", {
      bursts: [[{ call: "stepSnap", after: 50 }]],
      limits: { stepped: { steps: ["z"] } },
    });
    expect(stepped.jumps).toEqual([]);
  });

  it("treats a smooth 175-to-185 rotate across the seam as smooth, and a 90-degree snap as a jump", async () => {
    const smooth = await run("snaps.mjs", {
      bursts: [[{ call: "wrapRotate", after: 50 }]],
    });
    expect(smooth.jumps).toEqual([]);

    const snapped = await run("snaps.mjs", {
      bursts: [
        [
          { call: "wrapRotate", after: 50 },
          { call: "snapRotate", after: 250 },
        ],
      ],
    });
    expect(snapped.clean).toBe(false);
    expect(snapped.jumps.some((line) => line.startsWith("spinner turn jumps"))).toBe(true);
  });
});

describe("the cookie motion: the reference is clean and each scorer fault is found", () => {
  const cookieScript: unknown = JSON.parse(
    readFileSync(resolve("test/tools/motion/cookie.json"), "utf8"),
  );

  it("reports nothing on the reference cookie module, with every probe taken", async () => {
    const report = await run("cookie.mjs", cookieScript);
    const { probes, runs, ...rest } = report;
    expect(rest).toEqual({
      clean: true,
      jumps: [],
      settledOff: [],
      frameRate: [],
      errors: [],
      stillMoving: [],
      reduced: [],
      notes: [],
    });
    expect(Object.keys(probes)).toEqual(["hand-off", "flavours", "filled", "sealed"]);
    expect(Object.keys(runs)).toEqual(Object.keys(probes));
  });

  it.each([
    ["cookie-snap-add.mjs", "jumps", "jar-cookie position jumps"],
    ["cookie-raw-pointer.mjs", "jumps", "jar turn jumps"],
    ["cookie-restart-roll.mjs", "jumps", "cookie-0 position jumps"],
    ["cookie-hide-on-remove.mjs", "jumps", "opacity jumps"],
    ["cookie-random-crumbs.mjs", "frameRate", "crumb differs at half rate"],
    ["cookie-slot-by-landed.mjs", "settledOff", "jar-cookie"],
  ] as const)("finds %s through %s", async (module, finding, text) => {
    const report = await run(module, cookieScript);
    expect(report.clean).toBe(false);
    expect(report[finding].some((line) => line.includes(text))).toBe(true);
  });
});

describe("E76: stepped runs in the motion check", () => {
  it("reports a stepped bob on y at 8 fps as clean without limits.steps", async () => {
    const report = await run("stepped.mjs", {
      bursts: [[{ call: "start" }]],
      settle: 1500,
    });
    expect(report.jumps).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("still reports an off-grid jump of the stepped key y", async () => {
    // 8 fps grid ticks are at 0, 125, 250, 375 ms; 300 ms is off-grid.
    const report = await run("stepped.mjs", {
      bursts: [[{ call: "start" }, { call: "offGridJumpY", after: 300 }]],
      settle: 1000,
    });
    expect(report.clean).toBe(false);
    expect(report.jumps.some((line) => line.startsWith("kite position jumps"))).toBe(true);
  });

  it("still reports a jump of an unstepped key x even on a grid tick", async () => {
    // 250 ms is on the 8 fps grid, but x is not stepped.
    const report = await run("stepped.mjs", {
      bursts: [[{ call: "start" }, { call: "gridJumpX", after: 250 }]],
      settle: 1000,
    });
    expect(report.clean).toBe(false);
    expect(report.jumps.some((line) => line.startsWith("kite position jumps"))).toBe(true);
  });
});

describe("E78: jump and cut in the motion check", () => {
  it("does not report a jump-set value moving an element 500 px in one tick", async () => {
    const report = await run("jump-cut.mjs", {
      bursts: [[{ call: "jumpSlider", after: 50 }]],
      settle: 200,
    });
    expect(report.jumps).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("still reports an unmarked element jumping in the same tick as a jump set", async () => {
    const report = await run("jump-cut.mjs", {
      bursts: [[{ call: "jumpBoth", after: 50 }]],
      settle: 200,
    });
    expect(report.clean).toBe(false);
    expect(report.jumps.some((line) => line.startsWith("bystander position jumps"))).toBe(true);
    expect(report.jumps.some((line) => line.startsWith("slider"))).toBe(false);
  });

  it("does not report a jump on an element marked with cut()", async () => {
    const report = await run("jump-cut.mjs", {
      bursts: [[{ call: "cutElement", after: 50 }]],
      settle: 200,
    });
    expect(report.jumps).toEqual([]);
    expect(report.clean).toBe(true);
  });
});

describe("E76/E81: derived elements of stepped inputs in the motion check", () => {
  it("reports an element derived from an 8 fps stepped input, and a second-level derive, as clean", async () => {
    const report = await run("derived-stepped.mjs", {
      bursts: [[{ call: "start8" }]],
      settle: 1500,
    });
    expect(report.jumps).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("still reports a planted off-grid jump on a derived element whose input is stepped", async () => {
    // 8 fps grid ticks are at 0, 125, 250, 375 ms; 300 ms is off-grid.
    const report = await run("derived-stepped.mjs", {
      bursts: [[{ call: "start8" }, { call: "offGridJumpChild", after: 300 }]],
      settle: 1000,
    });
    expect(report.clean).toBe(false);
    expect(report.jumps.some((line) => line.startsWith("child position jumps"))).toBe(true);
  });

  it("reports a derived element with two stepped inputs at 8 and 12 fps as clean", async () => {
    const report = await run("derived-stepped.mjs", {
      bursts: [[{ call: "startBoth" }]],
      settle: 1500,
    });
    expect(report.jumps).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("reports a jump the derive function adds where its input moves smoothly", async () => {
    const report = await run("derived-stepped.mjs", {
      bursts: [[{ call: "flipSmooth" }]],
      settle: 1500,
    });
    expect(report.clean).toBe(false);
    expect(report.jumps.some((line) => line.startsWith("flip position jumps"))).toBe(true);
    expect(report.jumps.some((line) => line.startsWith("smooth "))).toBe(false);
  });

  it("does not judge a derived element across its input's steps key change", async () => {
    const report = await run("derived-stepped.mjs", {
      bursts: [[{ call: "switchInput" }]],
      settle: 500,
      limits: { switcher: { steps: ["x"] } },
    });
    expect(report.jumps).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("judges a derived element's smooth steps across its stepped input's steps as one list", async () => {
    const report = await run("derived-stepped.mjs", {
      bursts: [[{ call: "pairRun" }]],
      settle: 1500,
    });
    expect(report.jumps.filter((line) => line.startsWith("pair "))).toEqual([]);
  });
});

describe("E90: a step under its key group's floor is not a jump by default", () => {
  const opacities = (values: readonly number[]) => values.map((opacity) => ({ opacity }));
  const jumpsOf = (poses: readonly Pose[], group: string, limit?: number) =>
    jumpsIn(buildMotionJumpSteps(poses, group, limit === undefined ? {} : { limit }));

  it("leaves a 0.004 opacity step alone and still finds a 0.3 one", () => {
    expect(jumpsOf(opacities([0.5, 0.5, 0.5, 0.504, 0.504, 0.504]), "opacity")).toEqual([]);
    expect(jumpsOf(opacities([0, 0, 0, 0.3, 0.3, 0.3]), "opacity")).toEqual([2]);
  });

  it("leaves a 0.004 scale step alone and still finds a 0.2 one", () => {
    const scales = (values: readonly number[]) => values.map((scale) => ({ scale }));
    expect(jumpsOf(scales([1, 1, 1, 1.004, 1.004]), "scale")).toEqual([]);
    expect(jumpsOf(scales([1, 1, 1, 1.2, 1.2]), "scale")).toEqual([2]);
  });

  it("uses a `limits` entry as given, below the floor too", () => {
    expect(jumpsOf(opacities([0.5, 0.5, 0.5, 0.504, 0.504, 0.504]), "opacity", 0.001)).toEqual([2]);
  });
});

describe("E94: a probe lists each element's runs", () => {
  it("names the lane, move, at and state of each held run beside the poses", async () => {
    const report = await run("closed-form.mjs", {
      bursts: [[{ call: "go" }, { probe: "halfway", after: 500 }]],
    });
    expect(report.runs["halfway"]?.["box"]).toEqual([
      { lane: "main", move: "easeTo", at: 0, state: "running" },
    ]);
    expect(report.runs["halfway"]?.["box#2"]).toEqual([]);
  });
});

describe("E91: the module's scene is engine and node only", () => {
  it("reports a module that asks for clock as an error naming engine.time().current", async () => {
    const report = await run("asks-clock.mjs", { bursts: [[{ call: "go" }]] });
    expect(report.clean).toBe(false);
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0]).toContain('not "clock"');
    expect(report.errors[0]).toContain("engine.time().current");
  });
});

describe("E88: two taps on a kick in an add lane", () => {
  it("settle at neutral with no rest pose scale and no `rest`, and the check is clean", async () => {
    const report = await run("pill-kick.mjs", {
      bursts: [[{ call: "tap" }, { call: "tap", after: 120 }]],
    });
    expect(report.settledOff).toEqual([]);
    expect(report.jumps).toEqual([]);
    expect(report.clean).toBe(true);
  });
});

describe("E116: the reduced pass of the motion check", () => {
  const bursts = [[{ call: "go" }, { sweep: "scroll", from: 0, to: 1, ms: 300, after: 200 }]];

  it("is clean for what the engine stills, what the visitor drives and a run that asked to play", async () => {
    const report = await run("reduced.mjs", { bursts, reduced: true });
    expect(report.reduced).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("names what the module moves by itself, only when the script asks", async () => {
    const script = { bursts: [[{ call: "drift" }]], settle: 200 };
    expect((await run("reduced.mjs", script)).reduced).toEqual([]);
    const report = await run("reduced.mjs", { ...script, reduced: true });
    expect(report.reduced).toEqual([
      expect.stringMatching(/^drifter still moves on x with reduced motion \(\d+ frames, first at/),
    ]);
    expect(report.clean).toBe(false);
  });
});

describe("E122: a sweep that starts elsewhere than its input stands", () => {
  const sweep = (from: number, to: number) => ({ sweep: "scroll", from, to, ms: 1500 });

  it("names the jump as the script's and does not count it", async () => {
    const report = await run("reduced.mjs", { bursts: [[sweep(0, 0.2)], [sweep(0.9, 1)]] });
    expect(report.jumps).toEqual([]);
    expect(report.notes).toEqual([
      expect.stringMatching(
        /^a sweep of "scroll" starts at 0.9 where the script had left it at 0.2/,
      ),
    ]);
  });

  it("does not count the frames in which a smoothed input lands either", async () => {
    const report = await run("soft-scroll.mjs", { bursts: [[sweep(0, 0.2)], [sweep(0.9, 1)]] });
    expect(report.jumps).toEqual([]);
    expect(report.notes).toHaveLength(1);
  });

  it("still counts a jump the module makes elsewhere in that sweep", async () => {
    const report = await run("reduced.mjs", { bursts: [[sweep(0, 0.2)], [sweep(0.9, 1.5)]] });
    const jump = expect.stringContaining("leaper position jumps 1 time");
    expect(report.jumps).toEqual([jump, jump]);
  });

  it("says nothing of a sweep that goes on from the last one", async () => {
    const report = await run("reduced.mjs", { bursts: [[sweep(0, 0.2)], [sweep(0.2, 1)]] });
    expect(report).toMatchObject({ clean: true, notes: [] });
  });
});

describe("a turn that settles whole turns apart", () => {
  it("is the same place", async () => {
    const report = await run("reduced.mjs", {
      bursts: [
        [
          { call: "face", args: [350] },
          { call: "face", args: [170], after: 40 },
          { call: "face", args: [10], after: 40 },
        ],
      ],
    });
    expect(report.settledOff).toEqual([]);
  });
});

describe("a pass played in a thread of its own", () => {
  it("is an error of the check when its thread ends with no answer", async () => {
    const report = await run("stops-apart.mjs", { bursts: [[]] });
    expect(report.clean).toBe(false);
    expect(report.errors).toEqual(["the slow pass stopped: its thread ended with code 3"]);
  });
});

describe("a gesture in a motion script", () => {
  const throwIt = [
    { call: "grab" },
    { sweep: "move", from: 0, to: 120, ms: 100, after: 20 },
    { call: "drop" },
  ];

  it("keeps a throw's speed in every pass, and may sweep from 0 again", async () => {
    const bursts = [[{ gesture: throwIt }], [{ gesture: throwIt, after: 60 }]];
    expect(await run("throw.mjs", { bursts })).toMatchObject({ clean: true, notes: [] });
  });

  it("as steps of their own, the slow pass rests before the drop, which lands elsewhere", async () => {
    const report = await run("throw.mjs", { bursts: [throwIt], settle: 6000 });
    expect(report.settledOff).toEqual([expect.stringContaining("card settled off on x")]);
  });

  it("throws on a gesture that has no steps, holds another gesture or has a key of a step", () => {
    const parse = (entry: unknown) => () =>
      parseMotionScript(JSON.stringify({ bursts: [[entry]] }));
    expect(parse({ gesture: [] })).toThrow("bursts[0][0].gesture must be a list of steps");
    expect(parse({ gesture: [{ gesture: throwIt }] })).toThrow("bursts[0][0].gesture[0] must have");
    expect(parse({ gesture: throwIt, call: "grab" })).toThrow('only "gesture" and "after"');
    expect(parse({ gesture: throwIt, after: -1 })).toThrow(TypeError);
  });
});
