import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkPage, parseScript, serve } from "../../src/tools/index.ts";
import { launch, virtualSession } from "../../src/tools/page.ts";
import { ROOT } from "./fixtures.ts";

describe("E47: probe and frame steps in check", () => {
  const PROBE_PAGE = "test/tools/pages/probe.html";

  it("reports probes by label with all six fields, motion, ancestor opacity, and hidden state", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { scroll: 0.5, ms: 300 },
            { probe: "scrolled" },
            { click: "#move", after: 50 },
            { probe: "mid", after: 150 },
            { probe: "end", after: 600 },
          ],
        ],
        settle: 300,
      }),
    );

    const report = await checkPage(ROOT, PROBE_PAGE, script);
    expect(report.clean).toBe(true);
    expect(report.probes).toBeDefined();
    if (report.probes === undefined) return;

    expect(Object.keys(report.probes)).toEqual(["scrolled", "mid", "end"]);
    for (const label of ["scrolled", "mid", "end"]) {
      const seen = report.probes[label];
      expect(seen).toBeDefined();
      if (seen === undefined) continue;
      for (const key of ["mover", "faded", "hidden", "scrolled"]) {
        const entry = seen[key];
        expect(entry).toBeDefined();
        if (entry === undefined) continue;
        expect(typeof entry.x).toBe("number");
        expect(typeof entry.y).toBe("number");
        expect(typeof entry.width).toBe("number");
        expect(typeof entry.height).toBe("number");
        expect(typeof entry.opacity).toBe("number");
        expect(typeof entry.hidden).toBe("boolean");
      }
    }

    const midMover = report.probes.mid?.mover;
    const endMover = report.probes.end?.mover;
    expect(midMover).toBeDefined();
    expect(endMover).toBeDefined();
    if (midMover !== undefined && endMover !== undefined) {
      expect(midMover.x).not.toBe(endMover.x);
      expect(endMover.x).toBeGreaterThan(midMover.x);
    }
    expect(report.probes.end?.faded?.opacity).toBe(0.5);
    expect(report.probes.end?.faded?.hidden).toBe(false);
    expect(report.probes.end?.hidden?.hidden).toBe(true);
    expect(report.probes.end?.hidden?.opacity).toBe(0);
  });

  it("matches the frame read at the probe's moment in virtualSession", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { scroll: 0.5, ms: 300 },
            { probe: "scrolled" },
            { click: "#move", after: 50 },
            { probe: "mid", after: 150 },
            { probe: "end", after: 600 },
          ],
        ],
        settle: 300,
      }),
    );

    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const session = await virtualSession(
        browser,
        new URL(PROBE_PAGE, served.url).href,
        script,
        60,
      );
      expect(session.errors).toEqual([]);
      const endProbe = session.probes?.find((probe) => probe.label === "end");
      expect(endProbe).toBeDefined();
      if (endProbe === undefined) return;
      const frame = [...session.frames].reverse().find((f) => f.t <= endProbe.at);
      expect(frame).toBeDefined();
      if (frame === undefined) return;
      for (const [name, entry] of Object.entries(endProbe.seen)) {
        if (entry.hidden) continue;
        const place = frame.seen[name];
        expect(place).toBeDefined();
        if (place === undefined) continue;
        expect(Math.abs(entry.x - place.x)).toBeLessThanOrEqual(0.05);
        expect(Math.abs(entry.y - place.y)).toBeLessThanOrEqual(0.05);
      }
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("omits probes when the script has no probe or frame steps", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { scroll: 0.5, ms: 300 },
            { click: "#move", after: 50 },
          ],
        ],
        settle: 300,
      }),
    );

    const report = await checkPage(ROOT, PROBE_PAGE, script);
    expect(report.clean).toBe(true);
    expect("probes" in report).toBe(false);
    expect(report.errors).toEqual([]);
  });

  it("probes Three.js objects with projected width/height and opacity, including hidden ones", async () => {
    const script = parseScript(
      JSON.stringify({
        three: ["cube", "ghost"],
        bursts: [[{ probe: "start" }, ["#go", 0]]],
        settle: 300,
      }),
    );

    const report = await checkPage(ROOT, "test/tools/pages/three-follow.html", script);
    expect(report.clean).toBe(true);
    const start = report.probes?.start;
    expect(start).toBeDefined();
    if (start === undefined) return;
    const cubeKey = Object.keys(start).find((k) => k.startsWith("cube#"));
    const ghostKey = Object.keys(start).find((k) => k.startsWith("ghost#"));
    expect(cubeKey).toBeDefined();
    expect(ghostKey).toBeDefined();
    if (cubeKey === undefined || ghostKey === undefined) return;
    const cube = start[cubeKey];
    const ghost = start[ghostKey];
    expect(cube?.width).toBeGreaterThan(0);
    expect(cube?.height).toBeGreaterThan(0);
    expect(cube?.opacity).toBe(1);
    expect(cube?.hidden).toBe(false);
    expect(ghost?.hidden).toBe(true);
    expect(ghost?.opacity).toBe(0);
  });

  const frameScript = () =>
    parseScript(
      JSON.stringify({
        track: "[data-item]",
        name: "data-item",
        bursts: [
          [
            { frame: "top" },
            { scroll: 0.5, ms: 300 },
            { frame: "scrolled" },
            { click: "#move", after: 50 },
            { frame: "moved", after: 600 },
          ],
        ],
        settle: 300,
      }),
    );

  it("writes a labelled contact sheet PNG with three tiles for frame steps", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-check-sheet-"));
    const sheetPath = join(dir, "sheet.png");
    try {
      const report = await checkPage(ROOT, PROBE_PAGE, frameScript(), undefined, {
        sheet: sheetPath,
      });

      expect(report.clean).toBe(true);
      expect(report.sheet).toBe(sheetPath);
      const bytes = await readFile(sheetPath);
      expect(bytes.subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
      expect(bytes.readUInt32BE(16)).toBe(3 * (420 + 12) + 12);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("captures distinct PNGs at increasing times in virtualSession", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const session = await virtualSession(
        browser,
        new URL(PROBE_PAGE, served.url).href,
        frameScript(),
        60,
      );
      expect(session.errors).toEqual([]);
      const shots = session.shots;
      expect(shots).toBeDefined();
      if (shots === undefined) return;
      expect(shots.map((s) => s.label)).toEqual(["top", "scrolled", "moved"]);
      expect(shots[0]?.at).toBeLessThan(shots[1]?.at ?? -1);
      expect(shots[1]?.at).toBeLessThan(shots[2]?.at ?? -1);
      expect(shots[0]?.png.equals(shots[1]?.png ?? Buffer.alloc(0))).toBe(false);
      expect(shots[1]?.png.equals(shots[2]?.png ?? Buffer.alloc(0))).toBe(false);
      expect(shots[0]?.png.equals(shots[2]?.png ?? Buffer.alloc(0))).toBe(false);
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("draws a Three.js scene into a frame screenshot", async () => {
    const script = parseScript(
      JSON.stringify({
        three: ["cube"],
        bursts: [[{ frame: "start" }]],
        settle: 100,
      }),
    );
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const session = await virtualSession(
        browser,
        new URL("test/tools/pages/three-follow.html", served.url).href,
        script,
        60,
      );
      expect(session.errors).toEqual([]);
      const shot = session.shots?.[0];
      expect(shot).toBeDefined();
      if (shot === undefined) return;
      const page = await browser.newPage();
      try {
        await page.setContent(
          `<img id="shot" src="data:image/png;base64,${shot.png.toString("base64")}" />`,
        );
        const matches = await page.evaluate(async () => {
          const img = document.getElementById("shot");
          if (!(img instanceof HTMLImageElement)) return 0;
          await img.decode();
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext("2d");
          if (ctx === null) return 0;
          ctx.drawImage(img, 0, 0);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let count = 0;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i] ?? 0;
            const g = data[i + 1] ?? 0;
            const b = data[i + 2] ?? 0;
            if (Math.abs(r - 0x38) <= 40 && Math.abs(g - 0xbd) <= 40 && Math.abs(b - 0xf8) <= 40)
              count += 1;
          }
          return count;
        });
        expect(matches).toBeGreaterThan(100);
      } finally {
        await page.close();
      }
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("rejects checkPage with sheet when the script has no frame step and writes no file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-check-noframe-"));
    const sheetPath = join(dir, "sheet.png");
    try {
      const script = parseScript(
        JSON.stringify({
          track: "[data-item]",
          name: "data-item",
          bursts: [[{ click: "#move", after: 0 }]],
          settle: 200,
        }),
      );
      await expect(
        checkPage(ROOT, PROBE_PAGE, script, undefined, { sheet: sheetPath }),
      ).rejects.toThrow(new TypeError("gerak: --sheet needs a frame step in the script"));
      await expect(readFile(sheetPath)).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("runs gerak check --sheet from the CLI", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerak-check-sheet-cli-"));
    const scriptPath = join(dir, "script.json");
    const sheetPath = join(dir, "s.png");
    try {
      await writeFile(
        scriptPath,
        JSON.stringify({
          track: "[data-item]",
          name: "data-item",
          bursts: [
            [
              { frame: "top" },
              { scroll: 0.5, ms: 300 },
              { frame: "scrolled" },
              { click: "#move", after: 50 },
              { frame: "moved", after: 600 },
            ],
          ],
          settle: 300,
        }),
      );
      const run = spawnSync(
        process.execPath,
        [
          join(ROOT, "dist/tools/bin.js"),
          "check",
          ROOT,
          PROBE_PAGE,
          scriptPath,
          "--sheet",
          sheetPath,
        ],
        { cwd: ROOT, encoding: "utf8", timeout: 120_000 },
      );

      expect(run.status, run.stderr).toBe(0);
      const bytes = await readFile(sheetPath);
      expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
