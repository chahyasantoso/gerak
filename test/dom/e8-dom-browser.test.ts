import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));
const ORIGIN = "http://gerak.test";

const PAGE = `<!doctype html>
<html>
  <head>
    <script>
      window.framesAsked = 0;
      const ask = window.requestAnimationFrame.bind(window);
      window.uncountedFrame = ask;
      window.requestAnimationFrame = (callback) => {
        window.framesAsked += 1;
        return ask(callback);
      };
    </script>
    <script type="importmap">
      { "imports": { "gerak": "/core/index.js", "gerak/dom": "/dom/index.js" } }
    </script>
  </head>
  <body>
    <div id="box" style="width: 40px; height: 40px"></div>
    <div id="probe"></div>
    <div id="card3d" style="width: 40px; height: 40px"></div>
    <div id="counter"></div>
    <div id="transform-probe"></div>
    <div id="late-custom"></div>
    <svg width="60" height="60">
      <path id="svg-path" d="M0 0 L40 40" />
      <path id="svg-custom" d="M0 0 L40 40" />
    </svg>
    <script type="module">
      import { createEngine } from "gerak";
      import { createDomWriter, createFrameClock } from "gerak/dom";
      const engine = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
      const node = document.getElementById("box");
      const rest = { x: 0, y: 0, rotate: 0, scale: 1, scaleX: 1, scaleY: 1, opacity: 1, glow: 0 };
      const el = engine.element(node, rest);
      const move = (t) =>
        t > 300
          ? null
          : { x: (40 * t) / 300, y: 10, rotate: 15, scale: 1.5, scaleX: 2, scaleY: 0.5, opacity: 0.5, glow: 0.7 };
      window.startMove = () => el.run(move, {});
      window.removeBox = () => el.remove();
      const probe = document.getElementById("probe");
      const svgPath = document.getElementById("svg-path");
      const direct = createDomWriter();
      window.writeProbe = (pose) => {
        direct.write(probe, pose);
        return { transform: probe.style.transform, opacity: probe.style.opacity, glow: probe.style.getPropertyValue("--glow") };
      };
      window.writeSvg = (pose) => {
        direct.write(svgPath, pose);
        return {
          transform: svgPath.style.transform,
          opacity: svgPath.style.opacity,
          zIndex: svgPath.style.zIndex,
          draw: svgPath.style.getPropertyValue("--draw"),
        };
      };
      window.mountSvg = () => {
        engine.element(svgPath, { x: 6, y: -3, opacity: 0.5 });
        return {
          transform: svgPath.style.transform,
          opacity: svgPath.style.opacity,
        };
      };
      window.writeZ = (pose) => {
        direct.write(probe, pose);
        return {
          zIndex: probe.style.zIndex,
          cssZ: probe.style.getPropertyValue("--z"),
        };
      };
      const card3d = document.getElementById("card3d");
      const matrixEntries = (m) => [
        m.m11, m.m12, m.m13, m.m14,
        m.m21, m.m22, m.m23, m.m24,
        m.m31, m.m32, m.m33, m.m34,
        m.m41, m.m42, m.m43, m.m44,
      ];
      window.write3d = (pose, expectedTransform) => {
        direct.write(card3d, pose);
        const computed = getComputedStyle(card3d).transform;
        const actual = matrixEntries(new DOMMatrix(computed === "none" ? undefined : computed));
        const expected = matrixEntries(new DOMMatrix(expectedTransform || undefined));
        const withinTolerance = actual.every((v, i) => Math.abs(v - expected[i]) < 1e-6);
        return {
          withinTolerance,
          cssRotateX: card3d.style.getPropertyValue("--rotateX"),
          cssRotateY: card3d.style.getPropertyValue("--rotateY"),
          cssDepth: card3d.style.getPropertyValue("--depth"),
          cssPerspective: card3d.style.getPropertyValue("--perspective"),
          cssGlow: card3d.style.getPropertyValue("--glow"),
        };
      };
      const customCalls = [];
      const customWriter = createDomWriter({
        custom: {
          count: (target, value) => {
            customCalls.push(["count", target.id, value === undefined ? null : value]);
            target.textContent = value === undefined ? "" : String(Math.round(value));
          },
          draw: (target, value) => {
            customCalls.push(["draw", target.id, value === undefined ? null : value]);
            if (value === undefined) target.removeAttribute("stroke-dashoffset");
            else target.setAttribute("stroke-dashoffset", String(value));
          },
        },
      });
      window.writeCustom = (id, pose) => {
        customCalls.length = 0;
        const target = document.getElementById(id);
        customWriter.write(target, pose);
        return {
          calls: [...customCalls],
          text: target.textContent,
          strokeDashoffset: target.getAttribute("stroke-dashoffset"),
          cssCount: target.style.getPropertyValue("--count"),
          cssDraw: target.style.getPropertyValue("--draw"),
          transform: target.style.transform,
          opacity: target.style.opacity,
          zIndex: target.style.zIndex,
        };
      };
      window.checkTransformSkip = () => {
        const target = document.getElementById("transform-probe");
        const writer = createDomWriter();
        const observer = new MutationObserver(() => {});
        observer.observe(target, { attributes: true, attributeFilter: ["style"] });
        try {
          writer.write(target, { x: 10 });
          const firstMutations = observer.takeRecords().length;
          writer.write(target, { x: 10 });
          const sameMutations = observer.takeRecords().length;
          const afterSame = target.style.transform;
          writer.write(target, { x: 10, opacity: 0.5 });
          const withOpacity = target.style.transform;
          observer.takeRecords();
          writer.write(target, { x: 10, opacity: 0.8 });
          const opacityChangeMutations = observer.takeRecords().length;
          const afterOpacityChange = target.style.transform;
          writer.write(target, { x: 20, opacity: 0.8 });
          const changedMutations = observer.takeRecords().length;
          const afterChange = target.style.transform;
          writer.write(target, { glow: 0.5 });
          const afterDrop = target.style.transform;
          const glow = target.style.getPropertyValue("--glow");
          return {
            firstMutations,
            sameMutations,
            afterSame,
            withOpacity,
            opacityChangeMutations,
            afterOpacityChange,
            changedMutations,
            afterChange,
            afterDrop,
            glow,
          };
        } finally {
          observer.disconnect();
          writer.dispose();
        }
      };
      window.checkDomAddCustom = () => {
        const target = document.getElementById("late-custom");
        const writer = createDomWriter();
        const calls = [];
        writer.write(target, { foo: 2, opacity: 0.4 });
        const beforeFoo = target.style.getPropertyValue("--foo");
        const beforeOpacity = target.style.opacity;
        writer.addCustom({
          foo: (_node, value) => calls.push(["foo", value === undefined ? null : value]),
          opacity: (_node, value) => calls.push(["opacity", value === undefined ? null : value]),
        });
        writer.write(target, { foo: 5, opacity: 0.8 });
        const afterFoo = target.style.getPropertyValue("--foo");
        const afterOpacity = target.style.opacity;
        const firstCalls = [...calls];
        calls.length = 0;
        writer.write(target, {});
        const dropCalls = [...calls];
        calls.length = 0;
        writer.write(target, {});
        const secondDropCalls = [...calls];
        writer.dispose();
        let afterDispose = "";
        try {
          writer.addCustom({ late: () => {} });
        } catch (error) {
          afterDispose = error instanceof Error ? error.message : String(error);
        }
        return {
          beforeFoo,
          beforeOpacity,
          afterFoo,
          afterOpacity,
          firstCalls,
          dropCalls,
          secondDropCalls,
          afterDispose,
        };
      };
      window.ready = true;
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
  page = await browser.newPage();
  await page.route(`${ORIGIN}/**`, async (route) => {
    const { body, contentType } = await serve(new URL(route.request().url()).pathname);
    await route.fulfill({ body, contentType });
  });
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => Reflect.get(window, "ready") === true);
  // Two uncounted frames first, so a slow first frame of a cold browser cannot swallow the move.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const frame: unknown = Reflect.get(window, "uncountedFrame");
        if (typeof frame !== "function") return resolve();
        Reflect.apply(frame, window, [() => Reflect.apply(frame, window, [() => resolve()])]);
      }),
  );
  await page.evaluate(() => {
    const start: unknown = Reflect.get(window, "startMove");
    if (typeof start === "function") Reflect.apply(start, window, []);
  });
  await page.waitForTimeout(600);
});

afterAll(async () => {
  await browser?.close();
});

describe("E8: the DOM writer writes the pose, and the loop asks no frame while idle", () => {
  it("writes x, y, rotate and the scales as one transform, opacity, and a CSS variable", async () => {
    const written = await page.evaluate(() => {
      const node = document.getElementById("box");
      if (node === null) return null;
      const style = getComputedStyle(node);
      const matrix = new DOMMatrix(style.transform === "none" ? undefined : style.transform);
      return {
        x: matrix.e,
        y: matrix.f,
        across: Math.hypot(matrix.a, matrix.b),
        down: Math.hypot(matrix.c, matrix.d),
        rotate: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
        opacity: Number(style.opacity),
        glow: node.style.getPropertyValue("--glow").trim(),
      };
    });

    expect(written).not.toBeNull();
    expect(written?.x).toBeCloseTo(40, 3);
    expect(written?.y).toBeCloseTo(10, 3);
    expect(written?.across).toBeCloseTo(3, 3);
    expect(written?.down).toBeCloseTo(0.75, 3);
    expect(written?.rotate).toBeCloseTo(15, 3);
    expect(written?.opacity).toBeCloseTo(0.5, 3);
    expect(written?.glow).toBe("0.7");
  });

  it("asks frames while moving and none while idle", async () => {
    const asked = await page.evaluate(() => Number(Reflect.get(window, "framesAsked")));
    await page.waitForTimeout(300);
    const later = await page.evaluate(() => Number(Reflect.get(window, "framesAsked")));

    expect(asked).toBeGreaterThan(5);
    expect(later).toBe(asked);
  });

  it("clears what a pose stops carrying, and leaves out numbers that are not finite", async () => {
    const write = (pose: Record<string, number>) =>
      page.evaluate((given) => {
        const writeProbe = Reflect.get(window, "writeProbe");
        return typeof writeProbe === "function" ? String(JSON.stringify(writeProbe(given))) : "";
      }, pose);

    expect(JSON.parse(await write({ x: 5, glow: 1, opacity: 0.5 }))).toEqual({
      transform: "translate(5px, 0px)",
      opacity: "0.5",
      glow: "1",
    });
    expect(JSON.parse(await write({ rotate: 10 }))).toEqual({
      transform: "rotate(10deg)",
      opacity: "",
      glow: "",
    });
    expect(JSON.parse(await write({ x: Number.NaN, rotate: 20 }))).toEqual({
      transform: "rotate(20deg)",
      opacity: "",
      glow: "",
    });
    expect(JSON.parse(await write({ opacity: 1 }))).toEqual({
      transform: "",
      opacity: "1",
      glow: "",
    });
  });

  it("detach takes the node out of the page", async () => {
    await page.evaluate(() => {
      const remove = Reflect.get(window, "removeBox");
      if (typeof remove === "function") remove();
    });
    await page.waitForTimeout(100);

    expect(await page.evaluate(() => document.getElementById("box") === null)).toBe(true);
  });

  it("E13: writes and clears poses identically on SVG elements", async () => {
    const writeSvg = (pose: Record<string, number>) =>
      page.evaluate((given) => {
        const fn = Reflect.get(window, "writeSvg");
        return typeof fn === "function" ? String(JSON.stringify(fn(given))) : "";
      }, pose);

    expect(
      JSON.parse(await writeSvg({ x: 8, y: -4, rotate: 15, opacity: 0.5, draw: 0.4 })),
    ).toEqual({
      transform: "translate(8px, -4px) rotate(15deg)",
      opacity: "0.5",
      zIndex: "",
      draw: "0.4",
    });
    expect(JSON.parse(await writeSvg({ opacity: 1 }))).toEqual({
      transform: "",
      opacity: "1",
      zIndex: "",
      draw: "",
    });

    const rest = await page.evaluate(() => {
      const fn = Reflect.get(window, "mountSvg");
      return typeof fn === "function" ? String(JSON.stringify(fn())) : "";
    });
    expect(JSON.parse(rest)).toEqual({
      transform: "translate(6px, -3px)",
      opacity: "0.5",
    });
  });

  it("E14: maps z to rounded z-index and clears it when absent or non-finite", async () => {
    const writeZ = (pose: Record<string, number>) =>
      page.evaluate((given) => {
        const fn = Reflect.get(window, "writeZ");
        return typeof fn === "function" ? String(JSON.stringify(fn(given))) : "";
      }, pose);

    expect(JSON.parse(await writeZ({ z: 12.6 }))).toEqual({ zIndex: "13", cssZ: "" });
    expect(JSON.parse(await writeZ({ z: -0.2 }))).toEqual({ zIndex: "0", cssZ: "" });
    expect(JSON.parse(await writeZ({ z: -2.6 }))).toEqual({ zIndex: "-3", cssZ: "" });
    expect(JSON.parse(await writeZ({ z: Number.NaN }))).toEqual({ zIndex: "", cssZ: "" });
    expect(JSON.parse(await writeZ({ z: 4 }))).toEqual({ zIndex: "4", cssZ: "" });
    expect(JSON.parse(await writeZ({ x: 4 }))).toEqual({ zIndex: "", cssZ: "" });
  });

  it("E14: delegates custom properties exclusively with single-shot undefined clearing", async () => {
    const writeCustom = (id: string, pose: Record<string, number>) =>
      page.evaluate(
        ({ targetId, given }) => {
          const fn = Reflect.get(window, "writeCustom");
          return typeof fn === "function" ? String(JSON.stringify(fn(targetId, given))) : "";
        },
        { targetId: id, given: pose },
      );

    expect(JSON.parse(await writeCustom("counter", { count: 42, x: 12, opacity: 0.8 }))).toEqual({
      calls: [["count", "counter", 42]],
      text: "42",
      strokeDashoffset: null,
      cssCount: "",
      cssDraw: "",
      transform: "translate(12px, 0px)",
      opacity: "0.8",
      zIndex: "",
    });
    expect(JSON.parse(await writeCustom("counter", { x: 12 }))).toEqual({
      calls: [["count", "counter", null]],
      text: "",
      strokeDashoffset: null,
      cssCount: "",
      cssDraw: "",
      transform: "translate(12px, 0px)",
      opacity: "",
      zIndex: "",
    });
    expect(JSON.parse(await writeCustom("counter", { x: 14 }))).toEqual({
      calls: [],
      text: "",
      strokeDashoffset: null,
      cssCount: "",
      cssDraw: "",
      transform: "translate(14px, 0px)",
      opacity: "",
      zIndex: "",
    });
    expect(JSON.parse(await writeCustom("counter", { count: 5 }))).toMatchObject({
      calls: [["count", "counter", 5]],
      text: "5",
    });
    expect(JSON.parse(await writeCustom("counter", { count: Number.NaN }))).toMatchObject({
      calls: [["count", "counter", null]],
      text: "",
      cssCount: "",
    });
    expect(JSON.parse(await writeCustom("svg-custom", { draw: 0.25, z: 3 }))).toEqual({
      calls: [["draw", "svg-custom", 0.25]],
      text: "",
      strokeDashoffset: "0.25",
      cssCount: "",
      cssDraw: "",
      transform: "",
      opacity: "",
      zIndex: "3",
    });
    expect(JSON.parse(await writeCustom("svg-custom", {}))).toEqual({
      calls: [["draw", "svg-custom", null]],
      text: "",
      strokeDashoffset: null,
      cssCount: "",
      cssDraw: "",
      transform: "",
      opacity: "",
      zIndex: "",
    });
    expect(JSON.parse(await writeCustom("probe", { x: 1 }))).toMatchObject({
      calls: [],
      transform: "translate(1px, 0px)",
    });
  });

  it("E43: writes 3D transform matching DOMMatrix sequence, clears dropped 3D keys, and sets no CSS vars for them", async () => {
    const write3d = (pose: Record<string, number>, expectedTransform: string) =>
      page.evaluate(
        ({ given, expected }) => {
          const fn = Reflect.get(window, "write3d");
          return typeof fn === "function" ? String(JSON.stringify(fn(given, expected))) : "";
        },
        { given: pose, expected: expectedTransform },
      );

    expect(
      JSON.parse(
        await write3d(
          {
            perspective: 800,
            x: 12,
            y: -8,
            depth: 40,
            rotate: 15,
            rotateX: 20,
            rotateY: -30,
            scale: 1.2,
            scaleX: 0.8,
            scaleY: 0.7,
            glow: 0.7,
          },
          "perspective(800px) translate3d(12px, -8px, 40px) rotate(15deg) rotateX(20deg) rotateY(-30deg) scale(1.2) scaleX(0.8) scaleY(0.7)",
        ),
      ),
    ).toEqual({
      withinTolerance: true,
      cssRotateX: "",
      cssRotateY: "",
      cssDepth: "",
      cssPerspective: "",
      cssGlow: "0.7",
    });

    expect(
      JSON.parse(
        await write3d(
          { perspective: 800, x: 12, y: -8, depth: 40, rotate: 15, rotateX: 20 },
          "perspective(800px) translate3d(12px, -8px, 40px) rotate(15deg) rotateX(20deg)",
        ),
      ),
    ).toMatchObject({ withinTolerance: true });

    expect(
      JSON.parse(
        await write3d(
          { perspective: 800, x: 12, y: -8, rotate: 15, rotateX: 20 },
          "perspective(800px) translate(12px, -8px) rotate(15deg) rotateX(20deg)",
        ),
      ),
    ).toMatchObject({ withinTolerance: true });
  });

  it("E129: skips unchanged style.transform writes while updating and clearing when needed", async () => {
    const raw = await page.evaluate(() => {
      const fn = Reflect.get(window, "checkTransformSkip");
      return typeof fn === "function" ? JSON.stringify(fn()) : "";
    });
    expect(JSON.parse(raw)).toEqual({
      firstMutations: 1,
      sameMutations: 0,
      afterSame: "translate(10px, 0px)",
      withOpacity: "translate(10px, 0px)",
      opacityChangeMutations: 1,
      afterOpacityChange: "translate(10px, 0px)",
      changedMutations: 1,
      afterChange: "translate(20px, 0px)",
      afterDrop: "",
      glow: "0.5",
    });
  });

  it("E125: addCustom delegates late keys, clears prior CSS vars and built-ins, drops once, and throws after dispose", async () => {
    const raw = await page.evaluate(() => {
      const fn = Reflect.get(window, "checkDomAddCustom");
      return typeof fn === "function" ? JSON.stringify(fn()) : "";
    });
    expect(JSON.parse(raw)).toEqual({
      beforeFoo: "2",
      beforeOpacity: "0.4",
      afterFoo: "",
      afterOpacity: "",
      firstCalls: [
        ["foo", 5],
        ["opacity", 0.8],
      ],
      dropCalls: [
        ["foo", null],
        ["opacity", null],
      ],
      secondDropCalls: [],
      afterDispose: "gerak: addCustom after dispose",
    });
  });
});
