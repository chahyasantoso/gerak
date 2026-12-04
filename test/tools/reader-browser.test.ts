import { describe, expect, it } from "vitest";
import { checkPage, parseScript, serve } from "../../src/tools/index.ts";
import { launch, READ } from "../../src/tools/page.ts";
import { ROOT, isRecord } from "./fixtures.ts";

const PAGE = "test/tools/pages/readers.html";
const NAMES = ["card", "orb", "dot", "blip"];

function entryOf(seen: unknown, name: string): Record<string, unknown> {
  if (!isRecord(seen)) throw new TypeError("no entries");
  const key = Object.keys(seen).find((k) => k.startsWith(`${name}#`));
  const entry: unknown = key === undefined ? undefined : seen[key];
  if (!isRecord(entry)) throw new TypeError(`no entry for ${name}`);
  return entry;
}

describe("E57: one reader for every writer", () => {
  it("reads each writer's nodes by name: box, opacity, hidden and last pose", async () => {
    const served = await serve(ROOT);
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 800, height: 900 } });
      await page.addInitScript(READ);
      await page.goto(new URL(PAGE, served.url).href, { waitUntil: "networkidle" });
      const result = await page.evaluate((names) => {
        const readFn: unknown = Reflect.get(window, "__gerakReadFull");
        if (typeof readFn !== "function") return null;
        const card = document.getElementById("card")?.getBoundingClientRect();
        const flat = document.getElementById("flat")?.getBoundingClientRect();
        return {
          seen: Reflect.apply(readFn, window, [undefined, undefined, undefined, names]),
          tracked: Reflect.apply(readFn, window, ["[data-box]", "data-box", undefined, []]),
          card: card === undefined ? null : { x: card.x + card.width / 2, w: card.width },
          flat: flat === undefined ? null : { x: flat.left, y: flat.top },
        };
      }, NAMES);
      expect(result).not.toBeNull();
      if (result === null) return;

      const card = entryOf(result.seen, "card");
      expect(card.x).toBeCloseTo(result.card?.x ?? NaN, 3);
      expect(card.width).toBeCloseTo(100, 3);
      expect(card.height).toBeCloseTo(50, 3);
      expect(card.opacity).toBeCloseTo(0.8, 3);
      expect(card.hidden).toBe(false);
      expect(card.pose).toEqual({ x: 10, opacity: 0.8 });
      expect(card.surface).toBe("div#card");
      expect("differs" in card).toBe(false);

      const tracked = entryOf({ "card#t": Reflect.get(result.tracked, "card") }, "card");
      expect(tracked.pose).toEqual({ x: 10, opacity: 0.8 });

      const orb = entryOf(result.seen, "orb");
      expect(orb.width).toBeGreaterThan(0);
      expect(orb.opacity).toBe(1);
      expect(orb.hidden).toBe(false);
      expect(orb.pose).toEqual({ x: 0 });
      expect(orb.surface).toBe("canvas#deep");

      const dot = entryOf(result.seen, "dot");
      expect(dot.x).toBeCloseTo((result.flat?.x ?? NaN) + 40, 3);
      expect(dot.y).toBeCloseTo((result.flat?.y ?? NaN) + 30, 3);
      expect(dot.width).toBeCloseTo(20, 3);
      expect(dot.opacity).toBe(0.5);
      expect(dot.hidden).toBe(false);
      expect(dot.pose).toEqual({ x: 40, y: 30, scale: 2, opacity: 0.5 });
      expect(dot.surface).toBe("canvas#flat");

      const blip = entryOf(result.seen, "blip");
      expect(blip).toMatchObject({ x: 200, y: 300, width: 20, opacity: 0.9, hidden: false });
      expect(blip.pose).toEqual({ x: 0, opacity: 0.9 });
      await page.close();
    } finally {
      await browser.close();
      await served.close();
    }
  });

  it("check follows nodes of all four writers by name", async () => {
    const script = parseScript(
      JSON.stringify({
        follow: NAMES,
        bursts: [[{ probe: "start" }, { click: "#go", after: 0 }, { probe: "end", after: 700 }]],
        settle: 300,
      }),
    );
    const report = await checkPage(ROOT, PAGE, script);
    expect(report.overlapping.pageErrors).toEqual([]);
    const start = report.probes?.start;
    const end = report.probes?.end;
    expect(start).toBeDefined();
    expect(end).toBeDefined();
    for (const name of NAMES) {
      const before = entryOf(start, name);
      const after = entryOf(end, name);
      expect(after.hidden).toBe(false);
      expect(Number(after.x)).toBeGreaterThan(Number(before.x) + 10);
    }
  });
});
