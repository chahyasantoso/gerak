import { readFile } from "node:fs/promises";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const DIST = new URL("../../dist/", import.meta.url);
const ORIGIN = "http://gerak.test";
const PAGE = `<!doctype html>
<html>
  <head>
    <style>
      body { margin: 0; height: 6000px; }
      #stage { position: fixed; inset: 0; overflow: hidden; }
      #stage div { position: absolute; }
      .sheet { inset: 0; will-change: transform; background: repeating-conic-gradient(red 0 5deg, blue 0 9deg); }
      #tick { width: 9px; height: 9px; will-change: transform; }
      #low { position: absolute; top: 3000px; width: 90px; height: 90px; }
      #wrap { width: 0; height: 0; }
      #wrap div { top: -900px; width: 90px; height: 90px; background: lime; }
    </style>
    <script type="importmap">{ "imports": { "gerak/dom": "/gerak.browser.js" } }</script>
  </head>
  <body>
    <div id="low"></div>
    <div id="stage">
      <div id="tick"></div>
      <div id="group"><div class="sheet" id="sheet" style="width: 400px; height: 800px"></div></div>
      <div id="wrap"><div></div></div>
    </div>
    <script type="module">
      import { createDomWriter } from "gerak/dom";
      const writer = createDomWriter();
      const node = (id) => document.getElementById(id);
      const tick = document.getElementById("tick");
      let frames = 0;
      const step = () => {
        frames += 1;
        tick.style.transform = "translate(" + (frames % 50) + "px)";
        requestAnimationFrame(step);
      };
      window.__api = {
        write: (id, pose) => writer.write(node(id), pose),
        drawing: (id, how) => writer.drawing(node(id), how),
        detach: (id) => writer.detach(node(id)),
        dispose: () => writer.dispose(),
        style: (id) => node(id).getAttribute("style") ?? "",
        shown: (id) => getComputedStyle(node(id)).visibility === "visible",
        scroll: (y) => window.scrollTo({ top: y, behavior: "instant" }),
        tick: step,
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

const field = (from: unknown, ...path: readonly string[]): unknown =>
  path.reduce<unknown>(
    (at, key) => (typeof at === "object" && at !== null ? Reflect.get(at, key) : undefined),
    from,
  );

/** The MB of drawings the browser holds now, from its own memory dump. */
async function drawnMegabytes(): Promise<number> {
  const session = await browser.newBrowserCDPSession();
  const events: unknown[] = [];
  session.on("Tracing.dataCollected", ({ value }) => events.push(...value));
  const complete = new Promise<void>((resolve) =>
    session.once("Tracing.tracingComplete", () => resolve()),
  );
  await session.send("Tracing.start", {
    transferMode: "ReportEvents",
    traceConfig: {
      includedCategories: ["disabled-by-default-memory-infra"],
      excludedCategories: ["*"],
      memoryDumpConfig: { triggers: "" },
    },
  });
  await session.send("Tracing.requestMemoryDump", { levelOfDetail: "detailed" });
  await session.send("Tracing.end");
  await complete;
  await session.detach();
  let bytes = 0;
  for (const event of events) {
    const allocators = field(event, "args", "dumps", "allocators");
    if (typeof allocators !== "object" || allocators === null) continue;
    for (const [name, entry] of Object.entries(allocators)) {
      const size = field(entry, "attrs", "size", "value");
      if (name.startsWith("cc/tile_memory/") && typeof size === "string")
        bytes += Number.parseInt(size, 16);
    }
  }
  return bytes / 2 ** 20;
}

/** The sheet covers 400 x 800 px: over 1 MB when it is drawn, against the small tick alone. */
const HOLDS = { timeout: 20_000, interval: 500 };
const sheetIsHeld = () => expect.poll(drawnMegabytes, HOLDS).toBeGreaterThan(1);
const sheetIsLetGo = () => expect.poll(drawnMegabytes, HOLDS).toBeLessThan(1);

beforeAll(async () => {
  browser = await chromium.launch();
});

beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 400, height: 800 } });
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

afterEach(async () => {
  await page.close();
});

afterAll(async () => {
  await browser?.close();
});

describe("E111: a node's drawing is what the page last set, and auto until then", () => {
  it("writes no visibility and no other opacity on a node nobody set", async () => {
    await call("write", "sheet", { x: 9000, opacity: 0 });
    await page.waitForTimeout(200);
    expect(await call("style", "sheet")).not.toContain("visibility");
    expect(await call("style", "sheet")).toContain("opacity: 0;");
  });

  it("ahead: holds the drawing at opacity 0 with no pixel changed, and lets go after none", async () => {
    await call("tick");
    await call("write", "sheet", { opacity: 0 });
    await sheetIsLetGo();
    const clip = { x: 100, y: 100, width: 300, height: 700 };
    const before = await page.screenshot({ clip });
    await call("drawing", "sheet", "ahead");
    await sheetIsHeld();
    expect((await page.screenshot({ clip })).equals(before)).toBe(true);
    await call("write", "sheet", { opacity: 0.5 });
    expect(await call("style", "sheet")).toContain("opacity: 0.5;");
    await call("write", "sheet", { opacity: 0 });
    await expect.poll(() => call("style", "sheet")).toContain("opacity: 0;");
    await sheetIsHeld();

    await call("drawing", "sheet", "none");
    expect(await call("style", "sheet")).toContain("opacity: 0;");
    await sheetIsLetGo();
  }, 60_000);

  it("E118: ahead writes 0.001 while it is drawn, then the pose's own 0 with no call, and keeps the drawing", async () => {
    await call("tick");
    await call("write", "sheet", { opacity: 0 });
    await call("drawing", "sheet", "ahead");
    expect(await call("style", "sheet")).toContain("opacity: 0.001;");
    expect(await call("style", "sheet")).toContain("will-change: transform, opacity;");
    await expect.poll(() => call("style", "sheet")).toContain("opacity: 0;");
    await page.waitForTimeout(1500);
    await sheetIsHeld();
    await call("write", "sheet", { opacity: 1 });
    expect(await call("style", "sheet")).toContain("opacity: 1;");
    await call("drawing", "sheet", "auto");
    expect(await call("style", "sheet")).not.toContain("will-change");
  }, 60_000);

  it("ahead: ended before it was drawn, writes the pose's opacity and nothing later", async () => {
    await call("write", "sheet", { opacity: 0 });
    await call("drawing", "sheet", "ahead");
    await call("drawing", "sheet", "auto");
    expect(await call("style", "sheet")).toContain("opacity: 0;");
    await call("drawing", "sheet", "ahead");
    await call("dispose");
    await page.waitForTimeout(400);
    expect(await call("style", "sheet")).not.toContain("will-change");
  });

  it("none: lets go of all a group holds, a node the engine never wrote, and auto brings it back", async () => {
    await call("tick");
    await sheetIsHeld();
    await call("drawing", "group", "none");
    await call("write", "sheet", { x: 1, opacity: 1 });
    expect(await call("shown", "sheet")).toBe(false);
    await sheetIsLetGo();
    await call("drawing", "group", "auto");
    expect(await call("shown", "sheet")).toBe(true);
    await sheetIsHeld();
  }, 60_000);

  it("clears what it set on detach and on dispose", async () => {
    await call("write", "sheet", { x: 0 });
    await call("drawing", "sheet", "none");
    await call("drawing", "group", "none");
    const style = await page.evaluateHandle(() => document.getElementById("sheet"));
    await call("detach", "sheet");
    expect(await style.evaluate((node) => node?.style.visibility)).toBe("");
    await call("dispose");
    expect(await call("shown", "group")).toBe(true);
    await expect(call("drawing", "group", "none")).rejects.toThrow("after dispose");
  });
});

describe("E112: a near node is hidden only while its own box is over half a view away", () => {
  const shows = (id: string) => expect.poll(() => call("shown", id));

  it("hides beside a clipping stage, and shows again before it enters", async () => {
    await call("drawing", "sheet", "near");
    await call("write", "sheet", { x: 700 });
    await shows("sheet").toBe(false);
    await call("write", "sheet", { x: 550 });
    await shows("sheet").toBe(true);
    await call("write", "sheet", { y: 1300 });
    await shows("sheet").toBe(false);
    await call("drawing", "sheet", "auto");
    expect(await call("shown", "sheet")).toBe(true);
  });

  it("follows the page's own scroll", async () => {
    await call("drawing", "low", "near");
    await shows("low").toBe(false);
    await call("scroll", 1900);
    await shows("low").toBe(true);
    await call("scroll", 0);
    await shows("low").toBe(false);
  });

  it("leaves a wrapper with no box of its own shown", async () => {
    await call("write", "wrap", { y: 1700 });
    await call("drawing", "wrap", "near");
    await page.waitForTimeout(300);
    expect(await call("shown", "wrap")).toBe(true);
  });
});
