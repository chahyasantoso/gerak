import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));
const ORIGIN = "http://gerak.test";

const PAGE = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; padding: 0; }
      body { width: 1400px; height: 1400px; position: relative; }
      #box {
        position: absolute;
        left: 100px;
        top: 80px;
        width: 60px;
        height: 40px;
      }
      #ancestor {
        position: absolute;
        left: 200px;
        top: 100px;
        transform: translate(30px, 20px);
      }
      #child-of-ancestor {
        width: 40px;
        height: 40px;
      }
      #svg {
        position: absolute;
        left: 300px;
        top: 100px;
        width: 200px;
        height: 200px;
      }
      #list {
        position: absolute;
        left: 50px;
        top: 300px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .item {
        width: 100px;
        height: 40px;
      }
      #nested-wrap {
        position: absolute;
        left: 300px;
        top: 350px;
      }
      #nested-parent {
        padding: 10px;
        background: #eee;
      }
      #nested-child {
        width: 40px;
        height: 40px;
      }
      #stage {
        position: absolute;
        left: 120px;
        top: 60px;
        width: 300px;
        height: 200px;
        border: 8px solid #333;
        padding: 4px;
        box-sizing: content-box;
      }
      #slot {
        position: absolute;
        left: 20px;
        top: 10px;
        width: 40px;
        height: 30px;
      }
    </style>
    <script type="importmap">
      {
        "imports": {
          "gerak": "/core/index.js",
          "gerak/dom": "/dom/index.js",
          "gerak/moves": "/moves/index.js"
        }
      }
    </script>
  </head>
  <body>
    <div id="box"></div>
    <div id="ancestor"><div id="child-of-ancestor"></div></div>
    <svg id="svg" viewBox="0 0 200 200">
      <rect id="svg-rect" x="20" y="30" width="40" height="20" transform="translate(10, 15)" />
    </svg>
    <div id="list">
      <div id="item-a" class="item">A</div>
      <div id="item-b" class="item">B</div>
      <div id="item-c" class="item">C</div>
    </div>
    <div id="nested-wrap">
      <div id="nested-parent">
        <div id="nested-child"></div>
      </div>
    </div>
    <div id="stage"><div id="slot"></div></div>
    <script type="module">
      import { createEngine, createManualClock } from "gerak";
      import { createDomWriter, createFrameClock, isDomNode, place, relayout } from "gerak/dom";
      window.__api = { createEngine, createManualClock, createDomWriter, createFrameClock, isDomNode, place, relayout };
      window.__ready = true;
    </script>
  </body>
</html>`;

let browser: Browser;
let page: Page;

async function serve(path: string): Promise<{ body: Buffer | string; contentType: string }> {
  if (path === "/") return { body: PAGE, contentType: "text/html" };
  return { body: await readFile(`${DIST}${path.slice(1)}`), contentType: "text/javascript" };
}

beforeAll(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.route(`${ORIGIN}/**`, async (route) => {
    const { body, contentType } = await serve(new URL(route.request().url()).pathname);
    await route.fulfill({ body, contentType });
  });
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => Reflect.get(window, "__ready") === true);
});

beforeEach(async () => {
  await page.evaluate(() => {
    window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    const list = document.getElementById("list");
    const a = document.getElementById("item-a");
    const b = document.getElementById("item-b");
    const c = document.getElementById("item-c");
    if (list && a && b && c) {
      for (const el of [a, b, c]) el.style.removeProperty("transform");
      list.append(a, b, c);
    }
    const wrap = document.getElementById("nested-wrap");
    const parent = document.getElementById("nested-parent");
    const child = document.getElementById("nested-child");
    if (wrap && parent && child) {
      wrap.style.top = "350px";
      parent.style.removeProperty("transform");
      child.style.removeProperty("transform");
    }
  });
});

afterAll(async () => {
  await browser?.close();
});

describe("E32: place in Chromium", () => {
  it("ignores own inline transform (translate, rotate, scale), restores it, and counts scroll and ancestor", async () => {
    const result = await page.evaluate(() => {
      const { place } = Reflect.get(window, "__api");
      const box = document.getElementById("box");
      const child = document.getElementById("child-of-ancestor");
      if (!box || !child) throw new Error("missing nodes");

      box.style.setProperty(
        "transform",
        "translate(50px, -25px) rotate(35deg) scale(1.8)",
        "important",
      );
      window.scrollTo({ left: 40, top: 60, behavior: "instant" });

      const boxPlace = place(box);
      const afterTransform = box.style.getPropertyValue("transform");
      const afterPriority = box.style.getPropertyPriority("transform");

      child.style.transform = "translate(100px, 100px)";
      const childPlace = place(child);
      child.style.removeProperty("transform");

      return { boxPlace, afterTransform, afterPriority, childPlace };
    });

    expect(result.boxPlace.x).toBeCloseTo(130, 2);
    expect(result.boxPlace.y).toBeCloseTo(100, 2);
    expect(result.afterTransform).toBe("translate(50px, -25px) rotate(35deg) scale(1.8)");
    expect(result.afterPriority).toBe("important");
    expect(result.childPlace.x).toBeCloseTo(250, 2);
    expect(result.childPlace.y).toBeCloseTo(140, 2);
  });

  it("works on SVG nodes: ignores inline transform and counts SVG transform attribute", async () => {
    const result = await page.evaluate(() => {
      const { place } = Reflect.get(window, "__api");
      const rect = document.getElementById("svg-rect");
      if (!rect) throw new Error("missing #svg-rect");
      rect.style.transform = "translate(80px, -40px) rotate(45deg) scale(2)";
      const p = place(rect);
      const restored = rect.style.transform;
      rect.style.removeProperty("transform");
      return { p, restored };
    });

    // svg at (300, 100), rect at (20, 30) size (40, 20) + attr translate(10, 15) => centre (350, 155)
    expect(result.p.x).toBeCloseTo(350, 2);
    expect(result.p.y).toBeCloseTo(155, 2);
    expect(result.restored).toBe("translate(80px, -40px) rotate(45deg) scale(2)");
  });

  it("E37: place(node, origin) is place(node) minus origin's layout top left, ignoring origin's own inline transform", async () => {
    const result = await page.evaluate(() => {
      const { place } = Reflect.get(window, "__api");
      const box = document.getElementById("box");
      const svg = document.getElementById("svg");
      if (!box || !svg) throw new Error("missing nodes");

      svg.style.setProperty("transform", "translate(45px, -30px) scale(1.5)", "important");
      window.scrollTo({ left: 25, top: 35, behavior: "instant" });

      const fromPage = place(box);
      const fromOrigin = place(box, svg);
      const afterTransform = svg.style.getPropertyValue("transform");
      const afterPriority = svg.style.getPropertyPriority("transform");
      svg.style.removeProperty("transform");

      return { fromPage, fromOrigin, afterTransform, afterPriority };
    });

    // box centre is (130, 100); svg layout top-left is (300, 100) => (-170, 0)
    expect(result.fromPage.x).toBeCloseTo(130, 2);
    expect(result.fromPage.y).toBeCloseTo(100, 2);
    expect(result.fromOrigin.x).toBeCloseTo(-170, 2);
    expect(result.fromOrigin.y).toBeCloseTo(0, 2);
    expect(result.afterTransform).toBe("translate(45px, -30px) scale(1.5)");
    expect(result.afterPriority).toBe("important");
  });

  it("E37: place(node, origin) removes both inline transforms together and measures from origin's content box", async () => {
    const result = await page.evaluate(() => {
      const { place, isDomNode } = Reflect.get(window, "__api");
      const stage = document.getElementById("stage");
      const slot = document.getElementById("slot");
      const svgRect = document.getElementById("svg-rect");
      if (!stage || !slot || !svgRect) throw new Error("missing nodes");

      stage.style.transform = "translate(50px, 40px) scale(1.5)";
      slot.style.transform = "translate(30px, -20px) rotate(25deg)";
      const p = place(slot, stage);
      const stageAfter = stage.style.transform;
      const slotAfter = slot.style.transform;
      stage.style.removeProperty("transform");
      slot.style.removeProperty("transform");

      return {
        p,
        stageAfter,
        slotAfter,
        divIsDom: isDomNode(stage),
        svgIsDom: isDomNode(svgRect),
        textIsDom: isDomNode(document.createTextNode("x")),
        objIsDom: isDomNode({ style: {} }),
      };
    });

    // stage border=8, padding=4 => content-box top-left is (132, 72)
    // slot is position:absolute left:20 top:10 inside stage's padding box (128, 68), size 40x30
    // => slot centre is (128 + 20 + 20, 68 + 10 + 15) = (168, 93)
    // => relative to content-box top-left (132, 72): (36, 21)
    expect(result.p.x).toBeCloseTo(36, 2);
    expect(result.p.y).toBeCloseTo(21, 2);
    expect(result.stageAfter).toBe("translate(50px, 40px) scale(1.5)");
    expect(result.slotAfter).toBe("translate(30px, -20px) rotate(25deg)");
    expect(result.divIsDom).toBe(true);
    expect(result.svgIsDom).toBe(true);
    expect(result.textIsDom).toBe(false);
    expect(result.objIsDom).toBe(false);
  });

  it("E99: place with drawn counts the node's own inline transform, still leaves out origin's, and restores both", async () => {
    const result = await page.evaluate(() => {
      const { place } = Reflect.get(window, "__api");
      const box = document.getElementById("box");
      const stage = document.getElementById("stage");
      const slot = document.getElementById("slot");
      if (!box || !stage || !slot) throw new Error("missing nodes");

      window.scrollTo({ left: 40, top: 60, behavior: "instant" });
      box.style.transform = "translate(50px, -25px) rotate(35deg) scale(1.8)";
      const boxDrawn = place(box, undefined, { drawn: true });
      const boxLayout = place(box);
      box.style.removeProperty("transform");

      stage.style.transform = "translate(50px, 40px) scale(1.5)";
      slot.style.transform = "translate(30px, -20px) rotate(25deg) scale(2)";
      const slotDrawn = place(slot, stage, { drawn: true });
      const stageAfter = stage.style.transform;
      const slotAfter = slot.style.transform;
      stage.style.removeProperty("transform");
      slot.style.removeProperty("transform");

      return { boxDrawn, boxLayout, slotDrawn, stageAfter, slotAfter };
    });

    // box layout centre (130, 100) moved by its own translate; a centred rotate and scale keep the centre
    expect(result.boxDrawn.x).toBeCloseTo(180, 2);
    expect(result.boxDrawn.y).toBeCloseTo(75, 2);
    expect(result.boxLayout.x).toBeCloseTo(130, 2);
    // slot layout centre from stage's content box is (36, 21), moved by slot's own translate only
    expect(result.slotDrawn.x).toBeCloseTo(66, 2);
    expect(result.slotDrawn.y).toBeCloseTo(1, 2);
    expect(result.stageAfter).toBe("translate(50px, 40px) scale(1.5)");
    expect(result.slotAfter).toBe("translate(30px, -20px) rotate(25deg) scale(2)");
  });
});

describe("E33: relayout in Chromium", () => {
  it("keeps painted centre within 0.5 px synchronously on reorder, then lands at the new place", async () => {
    const result = await page.evaluate(() => {
      const { createEngine, createManualClock, createDomWriter, relayout } = Reflect.get(
        window,
        "__api",
      );
      const clock = createManualClock(0);
      const engine = createEngine({ clock, writer: createDomWriter() });
      const list = document.getElementById("list");
      const a = document.getElementById("item-a");
      const b = document.getElementById("item-b");
      const c = document.getElementById("item-c");
      if (!list || !a || !b || !c) throw new Error("missing list");
      const els = [a, b, c].map((n) => engine.element(n, { x: 0, y: 0 }));
      clock.step(16);

      const centre = (n: Element) => {
        const r = n.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      };
      const before = [a, b, c].map(centre);

      relayout(engine, els, () => {
        list.append(c, a, b);
      });
      const immediate = [a, b, c].map(centre);

      clock.to(2000);
      const settled = [a, b, c].map(centre);
      return { before, immediate, settled };
    });

    for (let i = 0; i < 3; i += 1) {
      expect(Math.abs(result.immediate[i]!.x - result.before[i]!.x)).toBeLessThan(0.5);
      expect(Math.abs(result.immediate[i]!.y - result.before[i]!.y)).toBeLessThan(0.5);
    }
    // After reorder c, a, b: c moves to slot 0, a to slot 1, b to slot 2
    expect(result.settled[2]!.y).toBeCloseTo(result.before[0]!.y, 1);
    expect(result.settled[0]!.y).toBeCloseTo(result.before[1]!.y, 1);
    expect(result.settled[1]!.y).toBeCloseTo(result.before[2]!.y, 1);
  });

  it("keeps painted centre within 0.5 px when called inside requestAnimationFrame", async () => {
    const result = await page.evaluate(
      () =>
        new Promise<{ beforeY: number; immediateY: number }>((resolve) => {
          const { createEngine, createFrameClock, createDomWriter, relayout } = Reflect.get(
            window,
            "__api",
          );
          const engine = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
          const list = document.getElementById("list");
          const a = document.getElementById("item-a");
          const b = document.getElementById("item-b");
          const c = document.getElementById("item-c");
          if (!list || !a || !b || !c) throw new Error("missing list");
          const els = [a, b, c].map((n) => engine.element(n, { x: 0, y: 0 }));

          requestAnimationFrame(() => {
            const r1 = a.getBoundingClientRect();
            const beforeY = r1.top + r1.height / 2;
            relayout(engine, els, () => {
              list.append(c, b, a);
            });
            const r2 = a.getBoundingClientRect();
            const immediateY = r2.top + r2.height / 2;
            resolve({ beforeY, immediateY });
          });
        }),
    );

    expect(Math.abs(result.immediateY - result.beforeY)).toBeLessThan(0.5);
  });

  it("keeps pose and speed continuous across a second relayout mid-travel", async () => {
    const result = await page.evaluate(() => {
      const { createEngine, createManualClock, createDomWriter, relayout } = Reflect.get(
        window,
        "__api",
      );
      const clock = createManualClock(0);
      const engine = createEngine({ clock, writer: createDomWriter() });
      const list = document.getElementById("list");
      const a = document.getElementById("item-a");
      const b = document.getElementById("item-b");
      const c = document.getElementById("item-c");
      if (!list || !a || !b || !c) throw new Error("missing list");
      const els = [a, b, c].map((n) => engine.element(n, { x: 0, y: 0 }));
      clock.step(16);

      const centreY = (n: Element) => {
        const r = n.getBoundingClientRect();
        return r.top + r.height / 2;
      };

      relayout(engine, els, () => {
        list.append(c, b, a);
      });

      clock.to(99);
      const y99 = centreY(a);
      clock.to(100);
      const y100 = centreY(a);
      const speedBefore = (y100 - y99) * 1000;

      relayout(engine, els, () => {
        list.append(a, b, c);
      });
      const y100After = centreY(a);
      clock.to(101);
      const y101 = centreY(a);
      const speedAfter = (y101 - y100After) * 1000;

      return { y100, y100After, speedBefore, speedAfter };
    });

    expect(Math.abs(result.y100After - result.y100)).toBeLessThan(0.5);
    expect(Math.abs(result.speedAfter - result.speedBefore)).toBeLessThan(40);
  });

  it("does not double-shift a listed child of a moved listed parent, and skips disconnected nodes", async () => {
    const result = await page.evaluate(() => {
      const { createEngine, createManualClock, createDomWriter, relayout } = Reflect.get(
        window,
        "__api",
      );
      const clock = createManualClock(0);
      const engine = createEngine({ clock, writer: createDomWriter() });
      const wrap = document.getElementById("nested-wrap");
      const parent = document.getElementById("nested-parent");
      const child = document.getElementById("nested-child");
      if (!wrap || !parent || !child) throw new Error("missing nested");
      const detached = document.createElement("div");

      const parentEl = engine.element(parent, { x: 0, y: 0 });
      const childEl = engine.element(child, { x: 0, y: 0 });
      const detachedEl = engine.element(detached, { x: 0, y: 0 });
      clock.step(16);

      const centreY = (n: Element) => {
        const r = n.getBoundingClientRect();
        return r.top + r.height / 2;
      };
      const parentBefore = centreY(parent);
      const childBefore = centreY(child);

      relayout(engine, [parentEl, childEl, detachedEl], () => {
        wrap.style.top = "450px";
      });

      const parentImmediate = centreY(parent);
      const childImmediate = centreY(child);
      const childTransform = child.style.transform;

      return { parentBefore, parentImmediate, childBefore, childImmediate, childTransform };
    });

    expect(Math.abs(result.parentImmediate - result.parentBefore)).toBeLessThan(0.5);
    expect(Math.abs(result.childImmediate - result.childBefore)).toBeLessThan(0.5);
    expect(result.childTransform).toBe("translate(0px, 0px)");
  });
});
