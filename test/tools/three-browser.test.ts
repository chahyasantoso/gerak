import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, isRecord } from "./fixtures.ts";
import { checkPage, parseScript, renderPage, replayPage, serve } from "../../src/tools/index.ts";
import { launch, READ } from "../../src/tools/page.ts";

describe("E38: a page with a Three.js scene", () => {
  const THREE_PAGE = "test/tools/pages/three.html";

  it("renders twice to the same bytes under --verify, with no page error", async () => {
    const out = await mkdtemp(join(tmpdir(), "gerak-render-three-"));
    try {
      const report = await renderPage(ROOT, THREE_PAGE, {
        ms: 300,
        fps: 30,
        width: 320,
        height: 180,
        out: join(out, "frames"),
        verify: true,
      });
      const names = (await readdir(join(out, "frames"))).sort();
      const first = await readFile(join(out, "frames", names[0] ?? ""));
      const last = await readFile(join(out, "frames", names.at(-1) ?? ""));

      expect(report.pageErrors).toEqual([]);
      expect(report.verified).toBe(true);
      expect(report.same).toBe(true);
      expect(report.differences).toEqual([]);
      expect(report.clean).toBe(true);
      expect(first.equals(last)).toBe(false);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });

  it("is loaded by check and replay with no page error", async () => {
    const script = parseScript(
      JSON.stringify({ track: "[data-slot]", name: "data-slot", bursts: [[]], settle: 400 }),
    );
    const checked = await checkPage(ROOT, THREE_PAGE, script);
    const replayed = await replayPage(ROOT, THREE_PAGE, script);

    // The page only holds its followed slot still: no page error, only the coverage error.
    expect(checked.errors).toEqual([
      "no followed node moved: clean would only mean no page errors",
    ]);
    expect(replayed.differences).toEqual([]);
    expect(replayed.same).toBe(true);
  });

  it("draws a cookie put on a DOM slot within 1 px of the slot's centre at pixel ratio 2", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      await page.goto(new URL(THREE_PAGE, served.url).href, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const found: unknown = await page.evaluate(() => {
        const check: unknown = Reflect.get(window, "__threeCheck");
        return typeof check === "function" ? Reflect.apply(check, window, []) : undefined;
      });

      expect(errors).toEqual([]);
      if (!isRecord(found) || !isRecord(found.drawn) || !isRecord(found.slot))
        throw new TypeError("__threeCheck found no drawn cookie");
      const { drawn: projected, slot } = found;
      if (
        typeof projected.x !== "number" ||
        typeof projected.y !== "number" ||
        typeof projected.count !== "number" ||
        typeof slot.x !== "number" ||
        typeof slot.y !== "number"
      )
        throw new TypeError("__threeCheck returned no numbers");
      expect(projected.count).toBeGreaterThan(0);
      expect(found.pixelRatio).toBe(2);
      expect(found.bufferWidth).toBe(2 * Number(found.clientWidth));
      expect(Math.hypot(projected.x - slot.x, projected.y - slot.y)).toBeLessThan(1);
    } finally {
      await browser.close();
      await served.close();
    }
  });
});

describe("E133: a shadow drawn under an object that fades", () => {
  it("stays under it with the documented blending, and changes sides without", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const page = await browser.newPage();
      const url = new URL("test/tools/pages/three-shadow.html", served.url).href;
      await page.goto(url, { waitUntil: "networkidle" });
      const drawn: unknown = await page.evaluate(() => Reflect.get(window, "__shadow"));
      const [clean, dark, floor] = [
        [0, 255, 0],
        [0, 128, 0],
        [128, 128, 128],
      ];
      // At opacity 1, 0.999 and 1 again: the disc's middle, then the shadow beside it.
      expect(drawn).toEqual({
        documented: { disc: [clean, clean, clean], beside: [floor, floor, floor] },
        seeThrough: { disc: [dark, clean, dark], beside: [floor, floor, floor] },
      });
    } finally {
      await browser.close();
      await served.close();
    }
  });
});

describe("E46: check and replay follow Three.js objects", () => {
  it("projects written objects to canvas CSS px and skips hidden ones", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.addInitScript(READ);
      await page.goto(new URL("test/tools/pages/three-follow.html", served.url).href, {
        waitUntil: "networkidle",
      });
      const result = await page.evaluate(() => {
        const expectedFn: unknown = Reflect.get(window, "__expected");
        const readFn: unknown = Reflect.get(window, "__gerakRead");
        if (typeof expectedFn !== "function" || typeof readFn !== "function") return null;
        const expected: unknown = Reflect.apply(expectedFn, window, []);
        const seen: unknown = Reflect.apply(readFn, window, [
          undefined,
          undefined,
          undefined,
          ["cube", "ghost"],
        ]);
        if (typeof expected !== "object" || expected === null) return null;
        if (typeof seen !== "object" || seen === null) return null;
        const expX: unknown = Reflect.get(expected, "x");
        const expY: unknown = Reflect.get(expected, "y");
        const expKey: unknown = Reflect.get(expected, "key");
        if (typeof expX !== "number" || typeof expY !== "number" || typeof expKey !== "string")
          return null;
        const keys = Object.keys(seen);
        const entry: unknown = Reflect.get(seen, expKey);
        const gotX: unknown =
          typeof entry === "object" && entry !== null ? Reflect.get(entry, "x") : undefined;
        const gotY: unknown =
          typeof entry === "object" && entry !== null ? Reflect.get(entry, "y") : undefined;
        return { expX, expY, expKey, keys, gotX, gotY };
      });
      expect(result).not.toBeNull();
      if (result === null) return;
      expect(result.expKey).toBe("cube#0");
      expect(result.keys).toEqual([result.expKey]);
      expect(typeof result.gotX).toBe("number");
      expect(typeof result.gotY).toBe("number");
      if (typeof result.gotX === "number" && typeof result.gotY === "number") {
        expect(Math.abs(result.gotX - result.expX)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(result.gotY - result.expY)).toBeLessThanOrEqual(0.5);
      }
      await page.close();
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("reads a hidden object's differs from the raw pose opacity, ignoring custom keys", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.goto(new URL("test/tools/pages/three-reader.html", served.url).href, {
        waitUntil: "networkidle",
      });
      const differs = await page.evaluate(() => {
        const list: unknown = Reflect.get(globalThis, "__gerakReaders");
        if (!Array.isArray(list)) return null;
        const out: Record<string, boolean> = {};
        for (const item of list) {
          const read: unknown = Reflect.get(item, "read");
          if (typeof read !== "function") continue;
          const entries: unknown = Reflect.apply(read, item, [["nan", "custom"]]);
          if (typeof entries !== "object" || entries === null) continue;
          for (const [key, entry] of Object.entries(entries))
            out[key.split("#")[0] ?? key] =
              typeof entry === "object" &&
              entry !== null &&
              typeof Reflect.get(entry, "differs") === "string";
        }
        return out;
      });
      expect(differs).toEqual({ nan: false, custom: true });
      await page.close();
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("E73: names same-named objects by first write, whatever ids Three.js gave them", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const sides = async (query: string): Promise<Record<string, string> | null> => {
        await page.goto(new URL(`test/tools/pages/three-names.html${query}`, served.url).href, {
          waitUntil: "networkidle",
        });
        return page.evaluate(() => {
          const list: unknown = Reflect.get(globalThis, "__gerakReaders");
          if (!Array.isArray(list)) return null;
          const out: Record<string, string> = {};
          for (const item of list) {
            const read: unknown = Reflect.get(item, "read");
            if (typeof read !== "function") continue;
            const entries: unknown = Reflect.apply(read, item, [["lid"]]);
            if (typeof entries !== "object" || entries === null) continue;
            for (const [key, entry] of Object.entries(entries)) {
              const x: unknown =
                typeof entry === "object" && entry !== null ? Reflect.get(entry, "x") : null;
              out[key] = typeof x === "number" && x < 200 ? "left" : "right";
            }
          }
          return out;
        });
      };
      const plain = await sides("");
      const flipped = await sides("?flip=1");
      expect(Object.keys(plain ?? {})).toHaveLength(2);
      expect(flipped).toEqual(plain);
      await page.close();
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("checkPage reports a jump on snap and is clean on ease", async () => {
    const script = parseScript(
      JSON.stringify({ three: ["cube"], bursts: [[["#go", 0]]], settle: 900 }),
    );
    const snapped = await checkPage(ROOT, "test/tools/pages/three-follow.html?snap=1", script);
    expect(snapped.clean).toBe(false);
    expect(snapped.jumps.some((jump) => jump.node.startsWith("cube#"))).toBe(true);

    const eased = await checkPage(ROOT, "test/tools/pages/three-follow.html", script);
    expect(eased.clean).toBe(true);
    expect(eased.followed.nodes).toBe(1);
  });

  it("replayPage matches across runs and frame rates on the easing page", async () => {
    const script = parseScript(
      JSON.stringify({ three: ["cube"], bursts: [[["#go", 0]]], settle: 900 }),
    );
    const report = await replayPage(ROOT, "test/tools/pages/three-follow.html", script);
    expect(report.same).toBe(true);
    expect(report.frames).toBeGreaterThan(0);
  });

  it("a DOM-only script without three follows only the DOM element", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-box]",
        name: "data-box",
        bursts: [[["#go", 0]]],
        settle: 900,
      }),
    );
    const report = await checkPage(ROOT, "test/tools/pages/three-follow.html", script);
    // Only the still button is followed, so the cube's move is not seen.
    expect(report.errors).toEqual(["no followed node moved: clean would only mean no page errors"]);
    expect(report.followed).toMatchObject({ elements: 1, nodes: 0, moved: 0 });
  });
});
