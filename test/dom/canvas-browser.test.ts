import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));
const ORIGIN = "http://gerak.test";

const PAGE = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; padding: 0; }
      #stage { display: block; width: 200px; height: 200px; }
      #scaled { display: block; width: 100px; height: 100px; }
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
    <canvas id="stage" width="200" height="200"></canvas>
    <canvas id="scaled" width="200" height="200"></canvas>
    <div id="dom-box"></div>
    <script type="module">
      import { createEngine, createManualClock } from "gerak";
      import { createCanvasWriter, createDomWriter, isDomNode, routeWriters } from "gerak/dom";
      import { easeTo } from "gerak/moves";
      window.__api = {
        createEngine,
        createManualClock,
        createCanvasWriter,
        createDomWriter,
        isDomNode,
        routeWriters,
        easeTo,
      };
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
  browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  await page.route(`${ORIGIN}/**`, async (route) => {
    const { body, contentType } = await serve(new URL(route.request().url()).pathname);
    await route.fulfill({ body, contentType });
  });
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => Reflect.get(window, "__ready") === true);
});

afterAll(async () => {
  await browser?.close();
});

describe("E42: createCanvasWriter in Chromium", () => {
  it("applies translate, clockwise rotate, scale and opacity in order", async () => {
    const result = await page.evaluate(() => {
      const { createCanvasWriter } = Reflect.get(window, "__api");
      const canvas = document.getElementById("stage");
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error("missing #stage");
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("missing 2d context");

      const writer = createCanvasWriter({
        canvas,
        draw: (ctx: CanvasRenderingContext2D) => {
          ctx.fillStyle = "#ff0000";
          ctx.fillRect(0, 0, 10, 4);
        },
      });

      const node = { id: "a" };
      writer.write(node, {
        x: 100,
        y: 100,
        rotate: 90,
        scale: 2,
        scaleX: 1,
        scaleY: 0.5,
        opacity: 0.5,
      });
      writer.flush?.();

      const pixel = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data];
      return {
        inside: pixel(98, 115),
        ccwSpot: pixel(102, 85),
        scaleBeforeRotateSpot: pixel(94, 105),
      };
    });

    expect(result.inside[0]).toBeGreaterThan(240);
    expect(result.inside[1]).toBe(0);
    expect(result.inside[2]).toBe(0);
    expect(result.inside[3]).toBeGreaterThanOrEqual(125);
    expect(result.inside[3]).toBeLessThanOrEqual(131);
    expect(result.ccwSpot[3]).toBe(0);
    expect(result.scaleBeforeRotateSpot[3]).toBe(0);
  });

  it("draws in ascending z order with non-finite z as 0 and ties in first-write order", async () => {
    const order = await page.evaluate(() => {
      const { createCanvasWriter } = Reflect.get(window, "__api");
      const canvas = document.getElementById("stage");
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error("missing #stage");
      const seen: string[] = [];
      const writer = createCanvasWriter({
        canvas,
        draw: (_ctx: CanvasRenderingContext2D, node: { id: string }) => {
          seen.push(node.id);
        },
      });

      const a = { id: "a" };
      const b = { id: "b" };
      const c = { id: "c" };
      const d = { id: "d" };
      const e = { id: "e" };
      writer.write(a, { z: 1 });
      writer.write(b, { z: Number.NaN });
      writer.write(c, { z: 0 });
      writer.write(d, { z: -2 });
      writer.write(e, { z: Number.POSITIVE_INFINITY });
      // Updating b keeps its first-write order ahead of c and e.
      writer.write(b, { x: 5, z: Number.NaN });
      writer.flush?.();
      return seen;
    });

    expect(order).toEqual(["d", "b", "c", "e", "a"]);
  });

  it("skips nodes whose opacity clamps to 0 and draws non-finite opacity at 1", async () => {
    const result = await page.evaluate(() => {
      const { createCanvasWriter } = Reflect.get(window, "__api");
      const canvas = document.getElementById("stage");
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error("missing #stage");
      const drawn: { id: string; alpha: number }[] = [];
      const writer = createCanvasWriter({
        canvas,
        draw: (ctx: CanvasRenderingContext2D, node: { id: string }) => {
          drawn.push({ id: node.id, alpha: ctx.globalAlpha });
        },
      });

      writer.write({ id: "neg" }, { opacity: -0.1 });
      writer.write({ id: "zero" }, { opacity: 0 });
      writer.write({ id: "nan" }, { opacity: Number.NaN });
      writer.write({ id: "inf" }, { opacity: Number.POSITIVE_INFINITY });
      writer.flush?.();
      return drawn;
    });

    expect(result).toEqual([
      { id: "nan", alpha: 1 },
      { id: "inf", alpha: 1 },
    ]);
  });

  it("starts each node on a fresh path so a callback without beginPath does not refill earlier nodes", async () => {
    const result = await page.evaluate(() => {
      const { createCanvasWriter } = Reflect.get(window, "__api");
      const canvas = document.getElementById("stage");
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error("missing #stage");
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("missing 2d context");

      const writer = createCanvasWriter({
        canvas,
        draw: (ctx: CanvasRenderingContext2D, node: { color: string }) => {
          ctx.fillStyle = node.color;
          ctx.rect(-10, -10, 20, 20);
          ctx.fill();
        },
      });

      writer.write({ color: "#ff0000" }, { x: 40, y: 40 });
      writer.write({ color: "#0000ff" }, { x: 120, y: 40 });
      writer.flush?.();

      return {
        first: [...context.getImageData(40, 40, 1, 1).data],
        second: [...context.getImageData(120, 40, 1, 1).data],
      };
    });

    expect(result.first).toEqual([255, 0, 0, 255]);
    expect(result.second).toEqual([0, 0, 255, 255]);
  });

  it("flushes only after a write or a detach of a held node, ignores DOM-only routed writes, and forgets detached nodes", async () => {
    const result = await page.evaluate(() => {
      const {
        createEngine,
        createManualClock,
        createCanvasWriter,
        createDomWriter,
        isDomNode,
        routeWriters,
        easeTo,
      } = Reflect.get(window, "__api");
      const canvas = document.getElementById("stage");
      const box = document.getElementById("dom-box");
      if (!(canvas instanceof HTMLCanvasElement) || box === null) throw new Error("missing nodes");
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("missing 2d context");

      let draws = 0;
      const canvasWriter = createCanvasWriter({
        canvas,
        draw: (ctx: CanvasRenderingContext2D, node: { color: string }) => {
          draws += 1;
          ctx.fillStyle = node.color;
          ctx.fillRect(-5, -5, 10, 10);
        },
      });

      // Idle flush and detaching an unknown node do not draw.
      canvasWriter.flush?.();
      canvasWriter.detach({ color: "#000000" });
      canvasWriter.flush?.();
      const afterIdle = draws;

      const clock = createManualClock(0);
      const writer = routeWriters(isDomNode, createDomWriter(), canvasWriter);
      const engine = createEngine({ clock, writer });

      const p1 = { color: "#00ff00" };
      const p2 = { color: "#0000ff" };
      const el1 = engine.element(p1, { x: 50, y: 50 });
      engine.element(p2, { x: 100, y: 50 });
      const domEl = engine.element(box, { x: 0 });
      clock.step(16);
      const afterInitial = draws;

      // DOM-only animation must not redraw the canvas.
      domEl.run(easeTo, { to: { x: 80 }, ms: 100 });
      clock.step(16);
      clock.step(16);
      clock.step(16);
      const afterDomOnly = draws;

      // Removing a held particle triggers a redraw and forgets it.
      el1.remove();
      clock.step(16);
      const afterRemove = draws;
      const p1Pixel = [...context.getImageData(50, 50, 1, 1).data];
      const p2Pixel = [...context.getImageData(100, 50, 1, 1).data];

      // A manual redraw still does not draw the detached particle.
      canvasWriter.redraw();
      const p1AfterRedraw = [...context.getImageData(50, 50, 1, 1).data];

      return {
        afterIdle,
        afterInitial,
        afterDomOnly,
        afterRemove,
        p1Pixel,
        p2Pixel,
        p1AfterRedraw,
      };
    });

    expect(result.afterIdle).toBe(0);
    expect(result.afterInitial).toBe(2);
    expect(result.afterDomOnly).toBe(2);
    expect(result.afterRemove).toBe(3);
    expect(result.p1Pixel[3]).toBe(0);
    expect(result.p2Pixel).toEqual([0, 0, 255, 255]);
    expect(result.p1AfterRedraw[3]).toBe(0);
  });

  it("scales drawing by canvas.width / canvas.clientWidth and redraws after a resize", async () => {
    const result = await page.evaluate(() => {
      const { createCanvasWriter } = Reflect.get(window, "__api");
      const canvas = document.getElementById("scaled");
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error("missing #scaled");
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("missing 2d context");

      const writer = createCanvasWriter({
        canvas,
        draw: (ctx: CanvasRenderingContext2D) => {
          ctx.fillStyle = "#22c55e";
          ctx.fillRect(-5, -5, 10, 10);
        },
      });

      writer.write({ id: "p" }, { x: 25, y: 25 });
      writer.flush?.();

      // CSS 100x100, buffer 200x200 => ratio 2 => centre at buffer (50, 50).
      const atRatio2 = [...context.getImageData(50, 50, 1, 1).data];
      const unscaledSpot = [...context.getImageData(25, 25, 1, 1).data];

      // Resizing clears the buffer; redraw() paints again at the new ratio 3.
      canvas.width = 300;
      canvas.height = 300;
      const afterResizeBeforeRedraw = [...context.getImageData(75, 75, 1, 1).data];
      writer.redraw();
      const atRatio3 = [...context.getImageData(75, 75, 1, 1).data];

      return { atRatio2, unscaledSpot, afterResizeBeforeRedraw, atRatio3 };
    });

    expect(result.atRatio2[3]).toBe(255);
    expect(result.atRatio2[1]).toBeGreaterThan(150);
    expect(result.unscaledSpot[3]).toBe(0);
    expect(result.afterResizeBeforeRedraw[3]).toBe(0);
    expect(result.atRatio3[3]).toBe(255);
    expect(result.atRatio3[1]).toBeGreaterThan(150);
  });

  it("E103: measures the canvas once, and draws again when its CSS width changes", async () => {
    const result = await page.evaluate(async () => {
      const { createCanvasWriter } = Reflect.get(window, "__api");
      const canvas = document.createElement("canvas");
      canvas.width = 200;
      canvas.height = 200;
      canvas.style.cssText = "display: block; width: 100px; height: 100px";
      document.body.append(canvas);
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("missing 2d context");
      let measured = 0;
      const width = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")?.get;
      if (width === undefined) throw new Error("missing clientWidth");
      Object.defineProperty(canvas, "clientWidth", {
        get: () => {
          measured += 1;
          return width.call(canvas);
        },
      });
      const painted = async () => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
      };

      const writer = createCanvasWriter({
        canvas,
        draw: (ctx: CanvasRenderingContext2D) => {
          ctx.fillStyle = "#22c55e";
          ctx.fillRect(-5, -5, 10, 10);
        },
      });
      const node = { id: "p" };
      writer.write(node, { x: 25, y: 25 });
      writer.flush?.();
      await painted();
      measured = 0;
      for (let i = 0; i < 10; i += 1) {
        writer.write(node, { x: 25, y: 25, hue: i });
        writer.flush?.();
      }
      const whileDrawing = measured;
      const alpha = (x: number, y: number) => context.getImageData(x, y, 1, 1).data[3];
      const before = { old: alpha(50, 50), next: alpha(25, 25) };

      // CSS 200 px on a 200 px bitmap: ratio 1, with nothing written since.
      canvas.style.width = "200px";
      await painted();
      const after = { old: alpha(50, 50), next: alpha(25, 25) };

      writer.dispose?.();
      canvas.style.width = "50px";
      await painted();
      const disposed = { next: alpha(25, 25) };
      canvas.remove();
      return { whileDrawing, before, after, disposed };
    });

    expect(result.whileDrawing).toBe(0);
    expect(result.before).toEqual({ old: 255, next: 0 });
    expect(result.after).toEqual({ old: 0, next: 255 });
    expect(result.disposed).toEqual({ next: 255 });
  });

  it("throws a TypeError when the canvas has no 2D context", async () => {
    const errorName = await page.evaluate(() => {
      const { createCanvasWriter } = Reflect.get(window, "__api");
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl");
      if (gl === null) throw new Error("expected webgl context");
      try {
        createCanvasWriter({ canvas, draw: () => {} });
        return "no-error";
      } catch (error) {
        return error instanceof Error ? error.name : String(error);
      }
    });

    expect(errorName).toBe("TypeError");
  });

  it("E83/E84: keeps draw order across keep-detach/write, puts plain-detached last, and disposes reader and writes", async () => {
    const result = await page.evaluate(() => {
      const { createCanvasWriter } = Reflect.get(window, "__api");
      const canvas = document.getElementById("stage");
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error("missing #stage");
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("missing 2d context");

      const readersBefore = Array.isArray(Reflect.get(window, "__gerakReaders"))
        ? Reflect.get(window, "__gerakReaders").length
        : 0;
      const writer = createCanvasWriter({
        canvas,
        draw: (ctx: CanvasRenderingContext2D, node: { color: string }) => {
          ctx.fillStyle = node.color;
          ctx.fillRect(-10, -10, 20, 20);
        },
      });
      const readersDuring = Reflect.get(window, "__gerakReaders").length;

      const p0 = { color: "#ff0000" };
      const p1 = { color: "#00ff00" };
      const p2 = { color: "#0000ff" };
      writer.write(p0, { x: 100, y: 100, z: 0 });
      writer.write(p1, { x: 100, y: 100, z: 0 });
      writer.write(p2, { x: 100, y: 100, z: 0 });
      const realSort = Array.prototype.sort;
      let sortsWithoutZ = 0;
      Array.prototype.sort = function (...args) {
        sortsWithoutZ += 1;
        return Reflect.apply(realSort, this, args);
      };
      try {
        writer.flush?.();
      } finally {
        Array.prototype.sort = realSort;
      }
      if (sortsWithoutZ !== 0) throw new Error(`expected 0 sorts without z, got ${sortsWithoutZ}`);
      const pixelBefore = [...context.getImageData(100, 100, 1, 1).data];

      // Keep-detach p0 and p1, restore in reverse order: p2 must still be on top.
      writer.detach(p0, { keep: true });
      writer.detach(p1, { keep: true });
      writer.write(p1, { x: 100, y: 100, z: 0 });
      writer.write(p0, { x: 100, y: 100, z: 0 });
      writer.flush?.();
      const pixelAfterKeepRestore = [...context.getImageData(100, 100, 1, 1).data];

      // Plain detach p0 then write: p0 gets a new order and draws last (on top).
      writer.detach(p0);
      writer.write(p0, { x: 100, y: 100, z: 0 });
      writer.flush?.();
      const pixelAfterPlainDetach = [...context.getImageData(100, 100, 1, 1).data];

      writer.dispose?.();
      const readersAfter = Reflect.get(window, "__gerakReaders").length;
      let writeError = "";
      try {
        writer.write(p0, { x: 100, y: 100 });
      } catch (err) {
        writeError = err instanceof Error ? err.message : String(err);
      }

      return {
        readersBefore,
        readersDuring,
        readersAfter,
        pixelBefore,
        pixelAfterKeepRestore,
        pixelAfterPlainDetach,
        writeError,
      };
    });

    expect(result.readersDuring).toBe(result.readersBefore + 1);
    expect(result.pixelBefore).toEqual([0, 0, 255, 255]);
    expect(result.pixelAfterKeepRestore).toEqual([0, 0, 255, 255]);
    expect(result.pixelAfterPlainDetach).toEqual([255, 0, 0, 255]);
    expect(result.readersAfter).toBe(result.readersBefore);
    expect(result.writeError).toBe("gerak: write after dispose");
  });
});
