import { readFile } from "node:fs/promises";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const DIST = new URL("../../dist/", import.meta.url);
const ORIGIN = "http://gerak.test";
const PAGE = `<!doctype html>
<html>
  <head>
    <script type="importmap">{ "imports": { "gerak": "/gerak.browser.js" } }</script>
  </head>
  <body>
    <div id="card" style="width: 90px; height: 90px; background: tomato"></div>
    <script type="module">
      import { createDomWriter, createEngine, createFrameClock, createFrameRecorder, easeTo, showFrames } from "gerak";
      let part = "menu";
      const recorder = createFrameRecorder(createFrameClock(), { part: () => part });
      const engine = createEngine({ clock: recorder.clock, writer: createDomWriter() });
      const card = engine.element(document.getElementById("card"), { x: 0 });
      window.api = {
        move: (ms) => { card.run(easeTo, { to: { x: 200 - card.pose().x }, ms }); },
        part: (name) => { part = name; },
        block: (ms) => requestAnimationFrame(function blockForLong() {
          const until = performance.now() + ms;
          while (performance.now() < until);
        }),
        report: () => recorder.report(),
        clear: () => recorder.clear(),
        stop: () => recorder.stop(),
        start: () => recorder.start(),
        show: () => { window.hide = showFrames(recorder); },
      };
    </script>
  </body>
</html>`;

let browser: Browser;
let page: Page;

const run = (code: string): Promise<unknown> => page.evaluate(code);

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

beforeEach(async () => {
  page = await browser.newPage();
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: PAGE });
    return route.fulfill({
      contentType: "text/javascript",
      body: await readFile(new URL(path.slice(1), DIST)),
    });
  });
  await page.goto(ORIGIN);
  await page.waitForFunction("window.api !== undefined");
  return () => page.close();
});

describe("E117: createFrameRecorder", () => {
  it("counts no gap while the page rests, or between one motion and the next", async () => {
    await page.waitForTimeout(300);
    expect(await run("api.report().parts")).toEqual([]);
    await run("api.move(200)");
    await page.waitForTimeout(500);
    const frames = await run("api.report().parts[0].frames");
    expect(frames).toBeGreaterThan(3);
    // The page blocks while nothing moves, which nobody sees.
    await run("api.block(300)");
    await page.waitForTimeout(500);
    await run("api.move(200)");
    await page.waitForTimeout(500);
    expect(await run("api.report().parts[0].worst")).toBeLessThan(250);
  });

  it("names the part and the script of a frame that came late", async () => {
    await run("api.move(1500)");
    await page.waitForTimeout(300);
    await run("api.part('pile')");
    await run("api.block(250)");
    await page.waitForTimeout(700);
    const report = await run("api.report()");
    expect(report).toMatchObject({ parts: [{ part: "menu" }, { part: "pile" }] });
    expect(await run("api.report().parts[1].worst")).toBeGreaterThan(170);
    expect(await run("api.report().slowest[0]")).toMatchObject({
      part: "pile",
      cause: expect.stringContaining("blockForLong"),
    });
    await run("api.clear()");
    expect(await run("api.report().slowest")).toEqual([]);
  });

  it("counts no gap between two frames at one time, as a page that loads can draw", async () => {
    await run("Object.defineProperty(document.timeline, 'currentTime', { value: 5 })");
    await run("api.clear(); api.move(200)");
    await page.waitForTimeout(400);
    expect(await run("api.report().parts")).toEqual([]);
  });

  it("shows its report on the page, out of the way of a finger", async () => {
    await run("api.show()");
    const box = page.locator("pre");
    expect(await box.textContent()).toBe("No frame seen yet: move something");
    await run("api.move(300)");
    await expect.poll(() => box.textContent()).toMatch(/^Screen: \d+ frames a second/);
    expect(await box.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe("none");
    await run("hide()");
    expect(await box.count()).toBe(0);
  });

  it("leaves the clock running once it is stopped, and notes again once it is started", async () => {
    await run("api.stop()");
    await run("api.move(100)");
    await page.waitForTimeout(400);
    expect(await run("document.getElementById('card').style.transform")).toBe(
      "translate(200px, 0px)",
    );
    expect(await run("api.report().parts")).toEqual([]);
    await run("api.start()");
    await run("api.move(300)");
    await page.waitForTimeout(500);
    expect(await run("api.report().parts[0].frames")).toBeGreaterThan(3);
  });
});
