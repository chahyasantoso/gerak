import { readFile } from "node:fs/promises";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
} from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const DIST = new URL("../../dist/", import.meta.url);
const ORIGIN = "http://gerak.test";
const PAGE = `<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width" />
    <style>
      body { margin: 0; height: 3000px; }
      .box { position: absolute; left: 100px; width: 100px; height: 100px; background: tomato; }
    </style>
    <script type="importmap">{ "imports": { "gerak": "/gerak.browser.js" } }</script>
  </head>
  <body>
    <div class="box" id="free" style="top: 100px; touch-action: manipulation"><input id="field" /></div>
    <div class="box" id="sideways" style="top: 250px"></div>
    <div class="box" id="eager" style="top: 400px"></div>
    <div class="box" id="held" style="top: 550px"></div>
    <script type="module">
      import {
        createDomWriter, createEngine, createFrameClock, createHand, drag, oscillate, springTo,
      } from "gerak";
      const heard = {};
      const stops = {};
      const listen = (id, options) => {
        const log = (heard[id] = []);
        const node = document.getElementById(id);
        node.addEventListener("click", () => log.push("click"));
        stops[id] = drag(node, {
          grab: (at) => log.push("grab " + at.pointer),
          move: (dx, dy) => log.push(dx + "," + dy),
          drop: (at) => log.push(at.cancelled ? "cancel" : "drop"),
        }, options);
      };
      listen("free");
      listen("sideways", { axis: "x" });
      listen("eager", { hold: 0 });

      const engine = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
      const node = document.getElementById("held");
      const card = engine.element(node, { x: 0, y: 0 });
      card.run(oscillate, { by: { y: 20 }, ms: 700 });
      const hand = createHand(engine, card);
      drag(node, hand, { hold: 0 });
      window.__api = {
        heard: (id) => heard[id].splice(0),
        stop: (id) => stops[id](),
        style: (id) => document.getElementById(id).getAttribute("style"),
        centre: () => {
          const box = node.getBoundingClientRect();
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        },
        pose: () => card.pose(),
        flags: () => ({ held: hand.held }),
        // Pulls the mouse that is down 60 px to the right, and lets go "rest" ms after its last move.
        flick: (rest) => {
          const from = performance.now();
          const send = (type, x, at) => {
            performance.now = () => from + at;
            document.body.dispatchEvent(
              new PointerEvent(type, { pointerId: 1, clientX: x, clientY: 180, bubbles: true }),
            );
          };
          for (let i = 1; i <= 3; i += 1) send("pointermove", 150 + i * 20, i * 16);
          send("pointerup", 210, 48 + rest);
          delete performance.now;
        },
      };
      window.__ready = true;
    </script>
  </body>
</html>`;

let browser: Browser;
let context: BrowserContext;
let page: Page;
let touch: CDPSession;

const call = <T>(name: string, ...args: readonly unknown[]): Promise<T> =>
  page.evaluate(
    ({ name, args }) => {
      const api = Reflect.get(window, "__api");
      return Reflect.apply(Reflect.get(api, name), api, args);
    },
    { name, args },
  );
const heard = (id: string) => call<string[]>("heard", id);
const scrolled = () => page.evaluate(() => window.scrollY);
const frames = () =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(0)))),
  );

const finger = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
  touch.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: type === "touchEnd" ? [] : [{ x, y }],
  });

/** Moves the finger there in steps of about 10 px, one a frame. */
async function swipe(from: readonly [number, number], to: readonly [number, number]) {
  const steps = 10;
  for (let i = 1; i <= steps; i += 1) {
    await finger(
      "touchMove",
      from[0] + ((to[0] - from[0]) * i) / steps,
      from[1] + ((to[1] - from[1]) * i) / steps,
    );
    await frames();
  }
}

beforeAll(async () => {
  browser = await chromium.launch();
});

beforeEach(async () => {
  context = await browser.newContext({ viewport: { width: 400, height: 800 }, hasTouch: true });
  page = await context.newPage();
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
  touch = await context.newCDPSession(page);
});

afterEach(async () => {
  await context.close();
});

afterAll(async () => {
  await browser?.close();
});

describe("E114: a mouse", () => {
  it("leaves a press that does not move a click", async () => {
    await page.mouse.click(150, 180);
    expect(await heard("free")).toEqual(["click"]);
  });

  it("drags after 3 px, outside the node too, and makes no click of it", async () => {
    await page.mouse.move(150, 180);
    await page.mouse.down();
    await page.mouse.move(152, 180);
    await page.mouse.move(160, 180);
    await page.mouse.move(360, 20);
    await page.mouse.up();
    const said = await heard("free");
    expect(said.slice(0, 3)).toEqual(["grab mouse", "7,0", "207,-160"]);
    expect(said.at(-1)).toBe("drop");

    await page.mouse.click(150, 180);
    expect(await heard("free")).toEqual(["click"]);
  });

  it("is told where it is once more only when it rested before it let go", async () => {
    const flick = async (rest: number) => {
      await page.mouse.move(150, 180);
      await page.mouse.down();
      await call("flick", rest);
      await page.mouse.up();
      return heard("free");
    };
    expect(await flick(20)).toEqual(["grab mouse", "17,0", "37,0", "57,0", "drop"]);
    expect(await flick(60)).toEqual(["grab mouse", "17,0", "37,0", "57,0", "57,0", "drop"]);
  });

  it("leaves a control inside the node alone", async () => {
    await page.mouse.move(120, 110);
    await page.mouse.down();
    await page.mouse.move(180, 180);
    await page.mouse.up();
    expect((await heard("free")).filter((entry) => entry.startsWith("grab"))).toEqual([]);
  });
});

describe("E114: a finger", () => {
  it("scrolls the page when it swipes from the node, and picks nothing up", async () => {
    await finger("touchStart", 150, 180);
    await swipe([150, 180], [150, 40]);
    await finger("touchEnd");
    expect(await scrolled()).toBeGreaterThan(80);
    expect(await heard("free")).toEqual([]);
  });

  it("picks up after it rests, and then holds the page still", async () => {
    await finger("touchStart", 150, 180);
    await page.waitForTimeout(350);
    expect(await heard("free")).toEqual(["grab touch"]);
    await swipe([150, 180], [150, 40]);
    await finger("touchEnd");
    const said = await heard("free");
    expect(said).toContain("0,-140");
    expect(said.at(-1)).toBe("drop");
    expect(await scrolled()).toBe(0);
  });

  it("picks up at once along the axis, and scrolls across it", async () => {
    await finger("touchStart", 150, 300);
    await swipe([150, 300], [250, 310]);
    await finger("touchEnd");
    const said = await heard("sideways");
    expect(said[0]).toBe("grab touch");
    expect(said.at(-1)).toBe("drop");
    expect(await scrolled()).toBe(0);

    await finger("touchStart", 150, 300);
    await swipe([150, 300], [155, 160]);
    await finger("touchEnd");
    expect(await heard("sideways")).toEqual([]);
    expect(await scrolled()).toBeGreaterThan(80);
  });

  it("picks up at once with no hold, and never scrolls from that node", async () => {
    await finger("touchStart", 150, 450);
    await swipe([150, 450], [150, 330]);
    await finger("touchEnd");
    expect((await heard("eager"))[0]).toBe("grab touch");
    expect(await scrolled()).toBe(0);
  });

  it("ignores a second finger", async () => {
    await finger("touchStart", 150, 450);
    await swipe([150, 450], [180, 450]);
    await heard("eager");
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [
        { x: 180, y: 450, id: 0 },
        { x: 120, y: 420, id: 1 },
      ],
    });
    await frames();
    expect((await heard("eager")).filter((entry) => !entry.includes(","))).toEqual([]);
  });
});

describe("stopping a drag", () => {
  it("lets go of what it holds and puts the node's own styles back", async () => {
    expect(await call("style", "free")).toContain("touch-action: auto");
    await page.mouse.move(150, 180);
    await page.mouse.down();
    await page.mouse.move(170, 180);
    await call("stop", "free");
    await page.mouse.move(300, 180);
    await page.mouse.up();
    expect((await heard("free")).filter((entry) => !entry.includes(","))).toEqual([
      "grab mouse",
      "cancel",
    ]);
    expect(await call("style", "free")).toBe("top: 100px; touch-action: manipulation;");
  });
});

describe("E113: a hand driven by a drag", () => {
  it("keeps the element under the finger while it bobs, and lets it go back", async () => {
    await frames();
    const from = await call<{ x: number; y: number }>("centre");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 4, from.y);
    await frames();
    const picked = await call<{ x: number; y: number }>("centre");
    await page.mouse.move(from.x + 104, from.y - 60, { steps: 5 });
    for (let i = 0; i < 4; i += 1) {
      await page.waitForTimeout(60);
      const now = await call<{ x: number; y: number }>("centre");
      expect(now.x - picked.x).toBeCloseTo(100, 1);
      expect(now.y - picked.y).toBeCloseTo(-60, 1);
    }
    expect(await call("flags")).toEqual({ held: true });
    await page.mouse.up();
    await page.waitForTimeout(800);
    expect(await call("flags")).toEqual({ held: false });
    expect((await call<{ x: number }>("pose")).x).toBe(0);
  });
});
