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
          "gerak": "/core/index.js",
          "gerak/moves": "/moves/index.js",
          "gerak/dom": "/dom/index.js"
        }
      }
    </script>
  </head>
  <body>
    <div id="box"></div>
    <script type="module">
      import { createManualClock, createTimeline } from "gerak";
      import { createDomWriter, scrubber } from "gerak/dom";
      import { easeTo } from "gerak/moves";

      window.__setup = () => {
        const clock = createManualClock(0);
        const box = document.getElementById("box");
        const timeline = createTimeline({
          clock,
          writer: createDomWriter(),
          ms: 1000,
          build: (engine) => {
            engine.element(box, { x: 0 }).run(easeTo, { to: { x: 200 }, ms: 1000 });
          },
        });
        const remove = scrubber(timeline);
        return { clock, timeline, remove };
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
  page = await browser.newPage({ viewport: { width: 800, height: 500 } });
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

describe("E29: scrubber in Chromium", () => {
  it("plays, pauses, seeks via range input, follows onTime, and removes itself cleanly", async () => {
    const result = await page.evaluate(() => {
      const { clock, timeline, remove } = Reflect.get(window, "__setup")();
      const button = document.querySelector("button");
      const range = document.querySelector<HTMLInputElement>('input[type="range"]');
      if (button === null || range === null) throw new Error("missing scrubber controls");
      const bar = button.parentElement;
      if (bar === null) throw new Error("missing scrubber bar");

      const initialLabel = button.textContent;
      const initialRange = range.value;
      const initialMax = range.max;
      const initialReadout = bar.textContent ?? "";

      // Button plays
      button.click();
      const afterPlay = { playing: timeline.playing, label: button.textContent };

      // Advances with clock and follows onTime
      clock.step(250);
      const afterStep = {
        time: timeline.time,
        rangeValue: range.value,
        readout: bar.textContent ?? "",
      };

      // Moving the range input pauses and seeks
      range.value = "600";
      range.dispatchEvent(new Event("input", { bubbles: true }));
      const afterInput = {
        playing: timeline.playing,
        time: timeline.time,
        label: button.textContent,
        readout: bar.textContent ?? "",
      };

      // Button plays then pauses
      button.click();
      const playingAgain = timeline.playing;
      button.click();
      const pausedAgain = timeline.playing;

      // Returned function removes the bar and unsubscribes
      remove();
      const connectedAfterRemove = bar.isConnected;
      timeline.seek(800);
      const rangeAfterRemove = range.value;

      return {
        initialLabel,
        initialRange,
        initialMax,
        initialReadout,
        afterPlay,
        afterStep,
        afterInput,
        playingAgain,
        pausedAgain,
        connectedAfterRemove,
        rangeAfterRemove,
      };
    });

    expect(result.initialLabel).toBe("Play");
    expect(result.initialRange).toBe("0");
    expect(result.initialMax).toBe("1000");
    expect(result.initialReadout).toContain("0 ms");
    expect(result.afterPlay).toEqual({ playing: true, label: "Pause" });
    expect(result.afterStep.time).toBe(250);
    expect(result.afterStep.rangeValue).toBe("250");
    expect(result.afterStep.readout).toContain("250 ms");
    expect(result.afterInput.playing).toBe(false);
    expect(result.afterInput.time).toBe(600);
    expect(result.afterInput.label).toBe("Play");
    expect(result.afterInput.readout).toContain("600 ms");
    expect(result.playingAgain).toBe(true);
    expect(result.pausedAgain).toBe(false);
    expect(result.connectedAfterRemove).toBe(false);
    expect(result.rangeAfterRemove).toBe("600");
  });
});
