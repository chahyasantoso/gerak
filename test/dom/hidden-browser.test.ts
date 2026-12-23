import { readFile } from "node:fs/promises";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DIST = new URL("../../dist/", import.meta.url);
const ORIGIN = "http://gerak.test";
const PAGE = `<!doctype html>
<html>
  <head>
    <style>
      body { margin: 0; height: 4000px; }
      #scene { width: 200px; height: 200px; }
    </style>
    <script type="importmap">
      { "imports": { "gerak": "/gerak.browser.js", "gerak/dom": "/gerak.browser.js", "gerak/moves": "/gerak.browser.js" } }
    </script>
  </head>
  <body>
    <div id="scene"><div id="leaf">leaf</div></div>
    <script type="module">
      import { createEngine } from "gerak";
      import { createDomWriter, createFrameClock, pauseWhenHidden } from "gerak/dom";
      import { oscillate } from "gerak/moves";

      const engine = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
      const time = engine.pausableTime();
      const leaf = engine.element(document.getElementById("leaf"), { rotate: 0 });
      leaf.run(oscillate, { by: { rotate: 10 }, ms: 1000 }, { time });
      const stop = pauseWhenHidden(time, document.getElementById("scene"));

      let asked = 0;
      const native = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => {
        asked += 1;
        return native(callback);
      };
      let hidden = false;
      Object.defineProperty(document, "hidden", { get: () => hidden });
      const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
      window.__api = {
        async scroll(y) {
          window.scrollTo({ top: y, behavior: "instant" });
          await settle();
          return time.running;
        },
        async hide(on) {
          hidden = on;
          document.dispatchEvent(new Event("visibilitychange"));
          await settle();
          return time.running;
        },
        async still() {
          const before = { asked, ms: time.current, style: leaf.node.style.transform };
          await settle();
          const after = { asked, ms: time.current, style: leaf.node.style.transform };
          return JSON.stringify(before) === JSON.stringify(after);
        },
        pause: () => time.pause(),
        resume: () => time.resume(),
        stop: () => (stop(), time.running),
      };
      window.__ready = true;
    </script>
  </body>
</html>`;

let browser: Browser;
let page: Page;

const call = (name: string, ...args: readonly unknown[]): Promise<unknown> =>
  page.evaluate(
    ({ name, args }) => {
      const api = Reflect.get(window, "__api");
      return Reflect.apply(Reflect.get(api, name), api, args);
    },
    { name, args },
  );

beforeAll(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") await route.fulfill({ body: PAGE, contentType: "text/html" });
    else
      await route.fulfill({
        body: await readFile(new URL(path.slice(1), DIST)),
        contentType: "text/javascript",
      });
  });
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => Reflect.get(window, "__ready") === true);
});

afterAll(async () => {
  await browser?.close();
});

describe("E109: pauseWhenHidden pauses a time only while its element is out of sight", () => {
  it("pauses off screen, with no frame asked for, and resumes on screen", async () => {
    expect(await call("scroll", 0)).toBe(true);
    expect(await call("still")).toBe(false);
    expect(await call("scroll", 2000)).toBe(false);
    expect(await call("still")).toBe(true);
    expect(await call("scroll", 0)).toBe(true);
    expect(await call("still")).toBe(false);
  });

  it("pauses in a hidden tab, and stays paused while it is still off screen", async () => {
    expect(await call("hide", true)).toBe(false);
    expect(await call("scroll", 2000)).toBe(false);
    expect(await call("hide", false)).toBe(false);
    expect(await call("scroll", 0)).toBe(true);
  });

  it("leaves a time the page paused itself alone", async () => {
    await call("pause");
    expect(await call("scroll", 2000)).toBe(false);
    expect(await call("scroll", 0)).toBe(false);
    await call("resume");
    expect(await call("scroll", 0)).toBe(true);
  });

  it("resumes what it paused when stopped, and pauses nothing after", async () => {
    expect(await call("scroll", 2000)).toBe(false);
    expect(await call("stop")).toBe(true);
    expect(await call("scroll", 0)).toBe(true);
    expect(await call("scroll", 2000)).toBe(true);
  });
});
