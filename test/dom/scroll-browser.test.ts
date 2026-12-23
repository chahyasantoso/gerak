import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));
const ORIGIN = "http://gerak.test";

const PAGE = `<!doctype html>
<html>
  <head>
    <style>
      html, body { margin: 0; padding: 0; }
      #page-spacer { height: 2000px; position: relative; }
      #pass-section { position: absolute; top: 500px; left: 0; width: 100px; height: 500px; }
      #pin-section { position: absolute; top: 500px; left: 120px; width: 100px; height: 1000px; }
      #short-section { position: absolute; top: 500px; left: 240px; width: 100px; height: 200px; }
      #container {
        position: fixed;
        top: 0;
        left: 400px;
        width: 150px;
        height: 200px;
        overflow-y: auto;
      }
      #container-content { height: 600px; }
      #flat-container {
        position: fixed;
        top: 0;
        left: 600px;
        width: 150px;
        height: 200px;
        overflow-y: auto;
      }
      #flat-content { height: 150px; }
    </style>
    <script type="importmap">
      { "imports": { "gerak": "/core/index.js", "gerak/dom": "/dom/index.js" } }
    </script>
  </head>
  <body>
    <div id="page-spacer">
      <div id="pass-section"></div>
      <div id="pin-section"></div>
      <div id="short-section"></div>
    </div>
    <div id="container"><div id="container-content"></div></div>
    <div id="flat-container"><div id="flat-content"></div></div>
    <script type="module">
      import { createEngine, createManualClock } from "gerak";
      import { createFrameClock, reducedMotion, scrollValue } from "gerak/dom";

      window.__api = {
        createEngine,
        createFrameClock,
        reducedMotion,
        scrollValue,
        fakeEngine() {
          const sets = [];
          const engine = createEngine({
            clock: createManualClock(0),
            writer: { write() {}, detach() {} },
          });
          engine.onCall((call) => {
            if (call.kind === "set") sets.push(call.n);
          });
          return { sets, engine };
        },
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

beforeEach(async () => {
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    const container = document.getElementById("container");
    if (container !== null) container.scrollTop = 0;
    const content = document.getElementById("container-content");
    if (content !== null) content.style.height = "600px";
  });
});

afterAll(async () => {
  await browser?.close();
});

describe("E24: scrollValue and reducedMotion in Chromium", () => {
  it("tracks page scroll range in [0, 1] and reads initial value without calling set", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      window.scrollTo({ top: 375, behavior: "instant" });
      const { engine, sets } = api.fakeEngine();
      const s = api.scrollValue(engine);
      const initial = s.value.current;
      const initialSets = sets.length;

      const scrollTo = (y: number) =>
        new Promise<number>((resolve) => {
          window.addEventListener("scroll", () => resolve(s.value.current), { once: true });
          window.scrollTo({ top: y, behavior: "instant" });
        });

      const atZero = await scrollTo(0);
      const atHalf = await scrollTo(750);
      const atEnd = await scrollTo(1500);
      s.stop();
      return { initial, initialSets, atZero, atHalf, atEnd };
    });

    expect(result.initial).toBeCloseTo(0.25, 4);
    expect(result.initialSets).toBe(0);
    expect(result.atZero).toBe(0);
    expect(result.atHalf).toBeCloseTo(0.5, 4);
    expect(result.atEnd).toBe(1);
  });

  it("tracks container scroll and returns 0 when there is no scrollable range", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const container = document.getElementById("container");
      const flat = document.getElementById("flat-container");
      const { engine: e1 } = api.fakeEngine();
      const { engine: e2 } = api.fakeEngine();
      const s = api.scrollValue(e1, { container });
      const flatScroll = api.scrollValue(e2, { container: flat });

      const scrollContainer = (y: number) =>
        new Promise<number>((resolve) => {
          container?.addEventListener("scroll", () => resolve(s.value.current), { once: true });
          if (container !== null) container.scrollTop = y;
        });

      const start = s.value.current;
      const quarter = await scrollContainer(100);
      const end = await scrollContainer(400);
      const flatVal = flatScroll.value.current;
      s.stop();
      flatScroll.stop();
      return { start, quarter, end, flatVal };
    });

    expect(result.start).toBe(0);
    expect(result.quarter).toBeCloseTo(0.25, 4);
    expect(result.end).toBe(1);
    expect(result.flatVal).toBe(0);
    expect(Number.isNaN(result.flatVal)).toBe(false);
  });

  it("computes section pass and pin spans at known scroll positions", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const passEl = document.getElementById("pass-section");
      const pinEl = document.getElementById("pin-section");
      const { engine: ePass } = api.fakeEngine();
      const { engine: ePin } = api.fakeEngine();
      const pass = api.scrollValue(ePass, { section: passEl });
      const pin = api.scrollValue(ePin, { section: pinEl, span: "pin" });

      const readAt = (y: number) =>
        new Promise<{ pass: number; pin: number }>((resolve) => {
          window.addEventListener(
            "scroll",
            () => resolve({ pass: pass.value.current, pin: pin.value.current }),
            { once: true },
          );
          window.scrollTo({ top: y, behavior: "instant" });
        });

      const at0 = { pass: pass.value.current, pin: pin.value.current };
      const at500 = await readAt(500);
      const at750 = await readAt(750);
      const at1000 = await readAt(1000);
      const at1200 = await readAt(1200);
      pass.stop();
      pin.stop();
      return { at0, at500, at750, at1000, at1200 };
    });

    expect(result.at0).toEqual({ pass: 0, pin: 0 });
    expect(result.at500.pass).toBeCloseTo(0.5, 4);
    expect(result.at500.pin).toBe(0);
    expect(result.at750.pass).toBeCloseTo(0.75, 4);
    expect(result.at750.pin).toBeCloseTo(0.5, 4);
    expect(result.at1000).toEqual({ pass: 1, pin: 1 });
    expect(result.at1200).toEqual({ pass: 1, pin: 1 });
  });

  it("steps 0 to 1 without NaN for a pin section shorter than the view", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const shortEl = document.getElementById("short-section");
      const { engine } = api.fakeEngine();
      const s = api.scrollValue(engine, { section: shortEl, span: "pin" });

      const readAt = (y: number) =>
        new Promise<number>((resolve) => {
          window.addEventListener("scroll", () => resolve(s.value.current), { once: true });
          window.scrollTo({ top: y, behavior: "instant" });
        });

      const at0 = s.value.current;
      const before = await readAt(499);
      const atTop = await readAt(500);
      const past = await readAt(700);
      s.stop();
      return { at0, before, atTop, past };
    });

    expect(result.at0).toBe(0);
    expect(result.before).toBe(0);
    expect(result.atTop).toBe(1);
    expect(result.past).toBe(1);
    expect(Number.isNaN(result.atTop)).toBe(false);
  });

  it("calls value.set only when the clamped number changes", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const pinEl = document.getElementById("pin-section");
      const { engine, sets } = api.fakeEngine();
      const s = api.scrollValue(engine, { section: pinEl, span: "pin" });

      const scrollTo = (y: number) =>
        new Promise<void>((resolve) => {
          window.addEventListener("scroll", () => resolve(), { once: true });
          window.scrollTo({ top: y, behavior: "instant" });
        });

      await scrollTo(100);
      await scrollTo(300);
      const setsBeforeRange = sets.length;
      await scrollTo(750);
      const setsInRange = sets.length;
      await scrollTo(1100);
      await scrollTo(1300);
      const setsAfterRange = sets.length;
      s.stop();
      return { setsBeforeRange, setsInRange, setsAfterRange };
    });

    expect(result.setsBeforeRange).toBe(0);
    expect(result.setsInRange).toBe(1);
    expect(result.setsAfterRange).toBe(2);
  });

  it("recomputes on resize", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const container = document.getElementById("container");
      const content = document.getElementById("container-content");
      if (container === null || content === null) return { before: -1, after: -1 };
      container.scrollTop = 200;
      const { engine } = api.fakeEngine();
      const s = api.scrollValue(engine, { container });
      const before = s.value.current;
      container.style.height = "100px";
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const after = s.value.current;
      container.style.height = "200px";
      s.stop();
      return { before, after };
    });

    expect(result.before).toBeCloseTo(0.5, 4);
    expect(result.after).toBeCloseTo(0.4, 4);
  });

  it("fires cross once per direction, never at creation, and stops on stop()", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      window.scrollTo({ top: 900, behavior: "instant" });
      const { engine, sets } = api.fakeEngine();
      const s = api.scrollValue(engine);
      const events: string[] = [];
      const off = s.cross(0.5, (dir: string) => events.push(dir));
      const atCreation = [...events];

      const scrollTo = (y: number) =>
        new Promise<void>((resolve) => {
          window.addEventListener("scroll", () => resolve(), { once: true });
          window.scrollTo({ top: y, behavior: "instant" });
        });

      await scrollTo(600);
      await scrollTo(300);
      await scrollTo(750);
      await scrollTo(1200);
      off();
      await scrollTo(0);

      const setsBeforeStop = sets.length;
      const lastBeforeStop = s.value.current;
      s.stop();
      await scrollTo(1500);
      return {
        atCreation,
        events,
        setsBeforeStop,
        setsAfterStop: sets.length,
        lastBeforeStop,
        lastAfterStop: s.value.current,
      };
    });

    expect(result.atCreation).toEqual([]);
    expect(result.events).toEqual(["back", "forward"]);
    expect(result.setsAfterStop).toBe(result.setsBeforeStop);
    expect(result.lastAfterStop).toBe(result.lastBeforeStop);
  });

  it("E77: a fast jump past several crossings fires them in pass order", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const { engine } = api.fakeEngine();
      const s = api.scrollValue(engine);
      const events: string[] = [];
      s.cross(0.6, (dir: string) => events.push(`0.6:${dir}`));
      s.cross(0.2, (dir: string) => events.push(`0.2:${dir}`));
      s.cross(0.4, (dir: string) => events.push(`0.4:${dir}`));

      const scrollTo = (y: number) =>
        new Promise<void>((resolve) => {
          window.addEventListener("scroll", () => resolve(), { once: true });
          window.scrollTo({ top: y, behavior: "instant" });
        });

      await scrollTo(1500);
      const goingDown = [...events];
      events.length = 0;
      await scrollTo(0);
      const goingUp = [...events];
      s.stop();
      return { goingDown, goingUp };
    });

    expect(result.goingDown).toEqual(["0.2:forward", "0.4:forward", "0.6:forward"]);
    expect(result.goingUp).toEqual(["0.6:back", "0.4:back", "0.2:back"]);
  });

  it("E110: what onChange sets is drawn in the frame of that scroll, a watch's one frame later", async () => {
    const frames = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const drawn = { fed: 0, watched: 0 };
      const engine = api.createEngine({
        clock: api.createFrameClock(),
        writer: {
          write: (node: "fed" | "watched", pose: { n: number }) => (drawn[node] = pose.n),
          detach() {},
        },
      });
      const scroll = api.scrollValue(engine);
      const inputs = { fed: engine.value(0), watched: engine.value(0) };
      const follow = (t: number) => ({ n: t });
      engine.element("fed", { n: 0 }).run(follow, {}, { time: inputs.fed });
      engine.element("watched", { n: 0 }).run(follow, {}, { time: inputs.watched });
      scroll.onChange((n: number) => inputs.fed.set(n));
      engine.watch(scroll.value, (n: number) => inputs.watched.set(n));

      const seen: { at: number; fed: number; watched: number }[] = [];
      for (let y = 0; y <= 600; y += 50) {
        window.scrollTo({ top: y, behavior: "instant" });
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = () => resolve();
            port2.postMessage(0);
          }),
        );
        seen.push({ at: window.scrollY / 1500, ...drawn });
      }
      scroll.stop();
      return seen;
    });

    const moved = frames.slice(2);
    expect(moved.length).toBeGreaterThan(5);
    moved.forEach((frame, i) => {
      expect(frame.fed).toBeCloseTo(frame.at, 6);
      expect(frame.watched).toBeCloseTo(frames[i + 1]?.at ?? NaN, 6);
    });
  });

  it("onChange calls at once and on each change, until its unsubscribe, a throw or stop()", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const s = api.scrollValue(api.fakeEngine().engine);
      const scrollTo = (y: number) =>
        new Promise<void>((resolve) => {
          window.addEventListener("scroll", () => resolve(), { once: true });
          window.scrollTo({ top: y, behavior: "instant" });
        });
      const kept: number[] = [];
      const left: number[] = [];
      let threw = 0;
      const errors: string[] = [];
      const onError = (event: ErrorEvent) => {
        errors.push(event.message);
        event.preventDefault();
      };
      window.addEventListener("error", onError);
      s.onChange((n: number) => {
        if (n > 0) {
          threw += 1;
          throw new Error("listener");
        }
      });
      const off = s.onChange((n: number) => left.push(n));
      s.onChange((n: number) => kept.push(n));
      await scrollTo(750);
      off();
      await scrollTo(1500);
      s.stop();
      await scrollTo(0);
      window.removeEventListener("error", onError);
      return { kept, left, threw, errors: errors.length };
    });

    expect(result).toEqual({ kept: [0, 0.5, 1], left: [0, 0.5], threw: 1, errors: 1 });
  });

  it("reports reducedMotion() from prefers-reduced-motion", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const reduced = await page.evaluate(() => Reflect.get(window, "__api").reducedMotion());
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const normal = await page.evaluate(() => Reflect.get(window, "__api").reducedMotion());

    expect(reduced).toBe(true);
    expect(normal).toBe(false);
  });

  it("E79: axis 'x' matches 'y' for a sideways page, container, and pass/pin sections with crossings", async () => {
    const result = await page.evaluate(async () => {
      const api = Reflect.get(window, "__api");
      const strip = document.createElement("div");
      strip.style.cssText = "position:absolute;top:0;left:0;width:2400px;height:10px;";
      const hPass = document.createElement("div");
      hPass.style.cssText = "position:absolute;top:0;left:800px;width:800px;height:10px;";
      const hPin = document.createElement("div");
      hPin.style.cssText = "position:absolute;top:0;left:800px;width:1600px;height:10px;";
      strip.append(hPass, hPin);

      const hBox = document.createElement("div");
      hBox.style.cssText =
        "position:fixed;top:220px;left:0;width:200px;height:100px;overflow-x:auto;";
      const hBoxContent = document.createElement("div");
      hBoxContent.style.cssText = "width:600px;height:50px;";
      hBox.append(hBoxContent);

      document.body.append(strip, hBox);

      const { engine: ePage } = api.fakeEngine();
      const { engine: ePass } = api.fakeEngine();
      const { engine: ePin } = api.fakeEngine();
      const { engine: eBox } = api.fakeEngine();

      const pageScroll = api.scrollValue(ePage, { axis: "x" });
      const passScroll = api.scrollValue(ePass, { section: hPass, axis: "x" });
      const pinScroll = api.scrollValue(ePin, { section: hPin, span: "pin", axis: "x" });
      const boxScroll = api.scrollValue(eBox, { container: hBox, axis: "x" });

      const crossings: string[] = [];
      pageScroll.cross(0.6, (dir: string) => crossings.push(`0.6:${dir}`));
      pageScroll.cross(0.2, (dir: string) => crossings.push(`0.2:${dir}`));
      pageScroll.cross(0.4, (dir: string) => crossings.push(`0.4:${dir}`));

      const scrollXTo = (x: number) =>
        new Promise<void>((resolve) => {
          window.addEventListener("scroll", () => resolve(), { once: true });
          window.scrollTo({ left: x, behavior: "instant" });
        });

      const scrollBoxX = (x: number) =>
        new Promise<number>((resolve) => {
          hBox.addEventListener("scroll", () => resolve(boxScroll.value.current), { once: true });
          hBox.scrollLeft = x;
        });

      await scrollXTo(800);
      const pageHalf = pageScroll.value.current;
      const at800 = { pass: passScroll.value.current, pin: pinScroll.value.current };
      await scrollXTo(1200);
      const at1200 = { pass: passScroll.value.current, pin: pinScroll.value.current };
      await scrollXTo(1600);
      const pageEnd = pageScroll.value.current;
      const forwardCrossings = [...crossings];
      crossings.length = 0;
      await scrollXTo(0);
      const backCrossings = [...crossings];

      const boxQuarter = await scrollBoxX(100);
      const boxEnd = await scrollBoxX(400);

      pageScroll.stop();
      passScroll.stop();
      pinScroll.stop();
      boxScroll.stop();
      strip.remove();
      hBox.remove();
      window.scrollTo({ left: 0, behavior: "instant" });

      return {
        pageHalf,
        pageEnd,
        at800,
        at1200,
        boxQuarter,
        boxEnd,
        forwardCrossings,
        backCrossings,
      };
    });

    expect(result.pageHalf).toBeCloseTo(0.5, 4);
    expect(result.pageEnd).toBe(1);
    expect(result.at800.pass).toBeCloseTo(0.5, 4);
    expect(result.at800.pin).toBe(0);
    expect(result.at1200.pass).toBeCloseTo(0.75, 4);
    expect(result.at1200.pin).toBeCloseTo(0.5, 4);
    expect(result.boxQuarter).toBeCloseTo(0.25, 4);
    expect(result.boxEnd).toBe(1);
    expect(result.forwardCrossings).toEqual(["0.2:forward", "0.4:forward", "0.6:forward"]);
    expect(result.backCrossings).toEqual(["0.6:back", "0.4:back", "0.2:back"]);
  });
});
