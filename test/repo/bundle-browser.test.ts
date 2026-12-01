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
    <script type="importmap">
      {
        "imports": {
          "gerak": "/gerak.browser.js",
          "gerak/moves": "/gerak.browser.js",
          "gerak/dom": "/gerak.browser.js"
        }
      }
    </script>
  </head>
  <body>
    <div id="box"></div>
    <script type="module">
      import { createEngine, createManualClock } from "gerak";
      import { easeTo } from "gerak/moves";
      import { createDomWriter } from "gerak/dom";

      const clock = createManualClock(0);
      const engine = createEngine({ clock, writer: createDomWriter() });
      const box = document.getElementById("box");
      const el = engine.element(box, { rest: { x: 0, opacity: 0.5 } });
      el.run(easeTo, { to: { x: 120, opacity: 1 }, ms: 100 });
      clock.to(100);
      window.__result = {
        transform: box.style.transform,
        opacity: box.style.opacity,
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
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 400, height: 300 } });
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

describe("E31: browser bundle in Chromium via import map", () => {
  it("runs an engine from gerak, gerak/moves and gerak/dom mapped to gerak.browser.js", async () => {
    const result = await page.evaluate(() => Reflect.get(window, "__result"));
    expect(result).toEqual({
      transform: "translate(120px, 0px)",
      opacity: "1",
    });
  });
});
