import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  createCollectingWriter,
  createEngine,
  createManualClock,
  createTimeline,
  type Engine,
} from "../../src/core/index.ts";
import { easeTo } from "../../src/moves/index.ts";
import { rig } from "../../src/rig/index.ts";
import { checkMotion, parseMotionScript } from "../../src/tools/index.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const RAD = Math.PI / 180;

describe("E82: gerak/rig", () => {
  it("computes forward kinematics for a 3-joint chain at rest, with keys, and with driver x, y, rotate", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const driver = engine.element("driver", {
      x: 10,
      y: 20,
      rotate: 30,
      a: 0,
      b: 0,
      c: 0,
    });
    const joints = rig(
      engine,
      driver,
      {
        joints: [
          { name: "a", length: 10, rest: 0 },
          { name: "b", parent: "a", length: 20, rest: 60 },
          { name: "c", parent: "b", length: 5, rest: -90 },
        ],
      },
      (name) => name,
    );

    expect(Object.keys(joints)).toEqual(["a", "b", "c"]);

    // Rest: driver at (10, 20), rotate 30.
    // a: angle 30, end = (10 + 10 cos 30, 20 + 10 sin 30)
    // b: angle 90, end = a + (0, 20)
    // c: angle 0, end = b + (5, 0)
    const ax0 = 10 + 10 * Math.cos(30 * RAD);
    const ay0 = 20 + 10 * Math.sin(30 * RAD);
    const bx0 = ax0 + 20 * Math.cos(90 * RAD);
    const by0 = ay0 + 20 * Math.sin(90 * RAD);
    const cx0 = bx0 + 5 * Math.cos(0);
    const cy0 = by0 + 5 * Math.sin(0);

    const pa0 = writer.poseAt("a", 0);
    const pb0 = writer.poseAt("b", 0);
    const pc0 = writer.poseAt("c", 0);
    expect(pa0?.x).toBeCloseTo(ax0, 6);
    expect(pa0?.y).toBeCloseTo(ay0, 6);
    expect(pa0?.rotate).toBeCloseTo(30, 6);
    expect(pb0?.x).toBeCloseTo(bx0, 6);
    expect(pb0?.y).toBeCloseTo(by0, 6);
    expect(pb0?.rotate).toBeCloseTo(90, 6);
    expect(pc0?.x).toBeCloseTo(cx0, 6);
    expect(pc0?.y).toBeCloseTo(cy0, 6);
    expect(pc0?.rotate).toBeCloseTo(0, 6);

    // Move driver x, y, rotate and joint keys.
    driver.run(easeTo, { to: { x: 5, y: -5, rotate: 10, a: 20, b: 30, c: 45 }, ms: 100 });
    clock.to(100);

    // a: 10 + 0 + 20 = 30
    // b: 30 + 60 + 30 = 120
    // c: 120 - 90 + 45 = 75
    const ax1 = 5 + 10 * Math.cos(30 * RAD);
    const ay1 = -5 + 10 * Math.sin(30 * RAD);
    const bx1 = ax1 + 20 * Math.cos(120 * RAD);
    const by1 = ay1 + 20 * Math.sin(120 * RAD);
    const cx1 = bx1 + 5 * Math.cos(75 * RAD);
    const cy1 = by1 + 5 * Math.sin(75 * RAD);

    const pc1 = writer.poseAt("c", 100);
    expect(pc1?.x).toBeCloseTo(cx1, 6);
    expect(pc1?.y).toBeCloseTo(cy1, 6);
    expect(pc1?.rotate).toBeCloseTo(75, 6);
  });

  it("solves reachable 2-bone IK within 1e-6 for cw and ccw with mirror elbows", () => {
    const solve = (bend: "cw" | "ccw") => {
      const clock = createManualClock(0);
      const writer = createCollectingWriter<string>(clock);
      const engine = createEngine({ clock, writer });
      const driver = engine.element("driver", { x: 0, y: 0, rotate: 0 });
      rig(
        engine,
        driver,
        {
          joints: [
            { name: "upper", length: 50, rest: 0 },
            { name: "lower", parent: "upper", length: 40, rest: 0 },
          ],
          ik: { upper: "upper", lower: "lower", target: { x: 60, y: 0 }, bend },
        },
        (name) => name,
      );
      return {
        upper: writer.poseAt("upper", 0),
        lower: writer.poseAt("lower", 0),
      };
    };

    const cw = solve("cw");
    const ccw = solve("ccw");

    expect(Math.hypot((cw.lower?.x ?? 0) - 60, (cw.lower?.y ?? 0) - 0)).toBeLessThan(1e-6);
    expect(Math.hypot((ccw.lower?.x ?? 0) - 60, (ccw.lower?.y ?? 0) - 0)).toBeLessThan(1e-6);
    // Mirror elbows across the x-axis: same x, opposite y.
    expect(cw.upper?.x).toBeCloseTo(ccw.upper?.x ?? 0, 6);
    expect(cw.upper?.y).toBeCloseTo(-(ccw.upper?.y ?? 0), 6);
    expect(Math.abs(cw.upper?.y ?? 0)).toBeGreaterThan(10);
  });

  it("leaves unreachable IK targets (too far and too near) straight toward the target", () => {
    const runCase = (target: { x: number; y: number }) => {
      const clock = createManualClock(0);
      const writer = createCollectingWriter<string>(clock);
      const engine = createEngine({ clock, writer });
      const driver = engine.element("driver", { x: 0, y: 0, rotate: 0 });
      rig(
        engine,
        driver,
        {
          joints: [
            { name: "upper", length: 50, rest: 0 },
            { name: "lower", parent: "upper", length: 30, rest: 0 },
          ],
          ik: { upper: "upper", lower: "lower", target, bend: "cw" },
        },
        (name) => name,
      );
      return {
        upper: writer.poseAt("upper", 0),
        lower: writer.poseAt("lower", 0),
      };
    };

    // Too far: d = 100 > 50 + 30 = 80, along +x/+y (45 deg)
    const far = runCase({ x: 100, y: 100 });
    expect(far.upper?.rotate).toBeCloseTo(45, 6);
    expect(far.lower?.rotate).toBeCloseTo(45, 6);
    expect(far.lower?.x).toBeCloseTo(80 * Math.cos(45 * RAD), 6);
    expect(far.lower?.y).toBeCloseTo(80 * Math.sin(45 * RAD), 6);

    // Too near: d = 10 < |50 - 30| = 20, along +y (90 deg)
    const near = runCase({ x: 0, y: 10 });
    expect(near.upper?.rotate).toBeCloseTo(90, 6);
    expect(near.lower?.rotate).toBeCloseTo(90, 6);
    expect(near.lower?.x).toBeCloseTo(0, 6);
    expect(near.lower?.y).toBeCloseTo(80, 6);
  });

  it("tracks a moving Element target each tick", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const driver = engine.element("driver", { x: 0, y: 0, rotate: 0 });
    const target = engine.element("target", { x: 50, y: 20 });
    rig(
      engine,
      driver,
      {
        joints: [
          { name: "upper", length: 50, rest: 0 },
          { name: "lower", parent: "upper", length: 50, rest: 0 },
        ],
        ik: { upper: "upper", lower: "lower", target, bend: "ccw" },
      },
      (name) => name,
    );
    target.run(easeTo, { to: { x: 30, y: 60 }, ms: 200 });

    for (const t of [0, 50, 100, 150, 200]) {
      clock.to(t);
      const pt = writer.poseAt("target", t);
      const pl = writer.poseAt("lower", t);
      expect(pt).toBeDefined();
      expect(pl).toBeDefined();
      expect(Math.hypot((pl?.x ?? 0) - (pt?.x ?? 0), (pl?.y ?? 0) - (pt?.y ?? 0))).toBeLessThan(
        1e-6,
      );
    }
  });

  it("gives identical joint poses across timeline seeks in different orders", () => {
    const build = (engine: Engine<string>): void => {
      const driver = engine.element("driver", { x: 0, y: 0, rotate: 0, hip: 0 });
      const target = engine.element("target", { x: 60, y: 10 });
      driver.run(easeTo, { to: { x: 20, hip: 15 }, ms: 300 });
      target.run(easeTo, { to: { x: 40, y: 50 }, ms: 300 });
      rig(
        engine,
        driver,
        {
          joints: [
            { name: "hip", length: 20, rest: -90 },
            { name: "upper", parent: "hip", length: 50, rest: 0 },
            { name: "lower", parent: "upper", length: 45, rest: 0 },
          ],
          ik: { upper: "upper", lower: "lower", target, bend: "cw" },
        },
        (name) => name,
      );
    };

    const sampleAt = (seeks: readonly number[]) => {
      const clock = createManualClock(0);
      const writer = createCollectingWriter<string>(clock);
      const tl = createTimeline({ clock, writer, ms: 400, build });
      for (const s of seeks) tl.seek(s);
      return {
        hip: writer.poseAt("hip", Number.POSITIVE_INFINITY),
        upper: writer.poseAt("upper", Number.POSITIVE_INFINITY),
        lower: writer.poseAt("lower", Number.POSITIVE_INFINITY),
      };
    };

    const a = sampleAt([180]);
    const b = sampleAt([350, 50, 180]);
    expect(a.lower).toBeDefined();
    expect(b).toEqual(a);
  });

  it("works in a motion module checked with checkMotion and reports joint poses cleanly", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-rig-motion-"));
    try {
      const movesUrl = pathToFileURL(join(ROOT, "dist/moves/index.js")).href;
      const rigUrl = pathToFileURL(join(ROOT, "dist/rig/index.js")).href;
      const modPath = join(dir, "arm.mjs");
      await writeFile(
        modPath,
        `import { easeTo } from ${JSON.stringify(movesUrl)};
import { rig } from ${JSON.stringify(rigUrl)};
export default function ({ engine, node }) {
  const driver = engine.element(node("driver"), { x: 0, y: 0, rotate: 0, shoulder: 0, elbow: 0 });
  rig(engine, driver, {
    joints: [
      { name: "shoulder", length: 40, rest: 0 },
      { name: "elbow", parent: "shoulder", length: 30, rest: 20 },
    ],
  }, (name) => node(name));
  return {
    wave() {
      driver.run(easeTo, { to: { shoulder: 45, elbow: -30 }, ms: 300 });
    },
  };
}
`,
      );
      const script = parseMotionScript(
        JSON.stringify({
          bursts: [
            [
              { call: "wave", after: 0 },
              { probe: "mid", after: 150 },
            ],
          ],
          settle: 400,
        }),
      );
      const report = await checkMotion(modPath, script);
      expect(report.clean).toBe(true);
      expect(report.probes["mid"]?.["shoulder"]).toBeDefined();
      expect(report.probes["mid"]?.["elbow"]).toBeDefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("throws RangeError starting with 'rig:' for invalid specs", () => {
    const clock = createManualClock(0);
    const writer = createCollectingWriter<string>(clock);
    const engine = createEngine({ clock, writer });
    const driver = engine.element("driver", { x: 0, y: 0 });

    const expectRigError = (fn: () => unknown) => {
      expect(fn).toThrow(RangeError);
      expect(fn).toThrow(/^rig:/);
    };

    // Duplicate name
    expectRigError(() =>
      rig(
        engine,
        driver,
        {
          joints: [
            { name: "a", length: 10, rest: 0 },
            { name: "a", length: 10, rest: 0 },
          ],
        },
        (n) => n,
      ),
    );
    // Unknown parent
    expectRigError(() =>
      rig(
        engine,
        driver,
        { joints: [{ name: "a", parent: "missing", length: 10, rest: 0 }] },
        (n) => n,
      ),
    );
    // Later parent
    expectRigError(() =>
      rig(
        engine,
        driver,
        {
          joints: [
            { name: "child", parent: "parent", length: 10, rest: 0 },
            { name: "parent", length: 10, rest: 0 },
          ],
        },
        (n) => n,
      ),
    );
    // Negative or non-finite length
    expectRigError(() =>
      rig(engine, driver, { joints: [{ name: "a", length: -1, rest: 0 }] }, (n) => n),
    );
    expectRigError(() =>
      rig(engine, driver, { joints: [{ name: "a", length: Number.NaN, rest: 0 }] }, (n) => n),
    );
    // Non-finite rest
    expectRigError(() =>
      rig(
        engine,
        driver,
        { joints: [{ name: "a", length: 10, rest: Number.POSITIVE_INFINITY }] },
        (n) => n,
      ),
    );
    // Unknown IK upper or lower
    expectRigError(() =>
      rig(
        engine,
        driver,
        {
          joints: [{ name: "a", length: 10, rest: 0 }],
          ik: { upper: "missing", lower: "a", target: { x: 5, y: 0 }, bend: "cw" },
        },
        (n) => n,
      ),
    );
    expectRigError(() =>
      rig(
        engine,
        driver,
        {
          joints: [{ name: "a", length: 10, rest: 0 }],
          ik: { upper: "a", lower: "missing", target: { x: 5, y: 0 }, bend: "cw" },
        },
        (n) => n,
      ),
    );
    // IK lower's parent is not upper
    expectRigError(() =>
      rig(
        engine,
        driver,
        {
          joints: [
            { name: "a", length: 10, rest: 0 },
            { name: "b", length: 10, rest: 0 },
          ],
          ik: { upper: "a", lower: "b", target: { x: 5, y: 0 }, bend: "cw" },
        },
        (n) => n,
      ),
    );
  });
});
