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
      html, body { margin: 0; padding: 0; font: 24px/1.4 sans-serif; }
      #narrow { width: 120px; }
    </style>
    <script type="importmap">
      { "imports": { "gerak/dom": "/dom/index.js" } }
    </script>
  </head>
  <body>
    <h1 id="headline">  Hello   world  </h1>
    <h1 id="narrow">Supercalifragilistic alpha beta</h1>
    <h1 id="emoji">Hi 👋🏽 ok</h1>
    <h1 id="flex" style="display: flex">Hi there</h1>
    <h1 id="replaced">Old text</h1>
    <script type="module">
      import { splitText } from "gerak/dom";
      window.__splitText = splitText;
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

describe("E30: splitText in Chromium", () => {
  it("splits into letters by default, preserves accessible text once, and re-splits original text", async () => {
    const result = await page.evaluate(() => {
      const splitText = Reflect.get(window, "__splitText");
      const el = document.getElementById("headline");
      if (el === null) throw new Error("missing #headline");

      const letters: HTMLElement[] = splitText(el);
      const letterTexts = letters.map((s) => s.textContent);
      const srSpans = [...el.children].filter((c) => c.getAttribute("aria-hidden") !== "true");
      const hiddenSpans = [...el.children].filter((c) => c.getAttribute("aria-hidden") === "true");
      const firstSrText = srSpans.map((c) => c.textContent);

      const words: HTMLElement[] = splitText(el, { by: "words" });
      const wordTexts = words.map((s) => s.textContent);
      const secondSrSpans = [...el.children].filter(
        (c) => c.getAttribute("aria-hidden") !== "true",
      );
      const secondSrText = secondSrSpans.map((c) => c.textContent);

      return {
        letterTexts,
        firstSrText,
        hiddenCount: hiddenSpans.length,
        wordTexts,
        secondSrText,
      };
    });

    expect(result.letterTexts).toEqual(["H", "e", "l", "l", "o", "w", "o", "r", "l", "d"]);
    expect(result.firstSrText).toEqual(["Hello world"]);
    expect(result.hiddenCount).toBe(3);
    expect(result.wordTexts).toEqual(["Hello", "world"]);
    expect(result.secondSrText).toEqual(["Hello world"]);
  });

  it("splits by grapheme cluster", async () => {
    const graphemes = await page.evaluate(() => {
      const splitText = Reflect.get(window, "__splitText");
      const el = document.getElementById("emoji");
      if (el === null) throw new Error("missing #emoji");
      const spans: HTMLElement[] = splitText(el);
      return spans.map((s) => s.textContent);
    });

    expect(graphemes).toEqual(["H", "i", "👋🏽", "o", "k"]);
  });

  it("wraps words so no word's letters land on two lines", async () => {
    const wordTops = await page.evaluate(() => {
      const splitText = Reflect.get(window, "__splitText");
      const el = document.getElementById("narrow");
      if (el === null) throw new Error("missing #narrow");
      splitText(el);
      const wordSpans = [...el.children].filter(
        (c) => c.getAttribute("aria-hidden") === "true" && c.textContent !== " ",
      );
      return wordSpans.map((word) =>
        [...word.children].map((letter) => Math.round(letter.getBoundingClientRect().top)),
      );
    });

    expect(wordTops.length).toBe(3);
    expect(new Set(wordTops.map((tops) => tops[0])).size).toBeGreaterThan(1);
    for (const tops of wordTops) {
      expect(tops.length).toBeGreaterThan(0);
      const first = tops[0];
      expect(tops.every((top) => top === first)).toBe(true);
    }
  });

  it("keeps the space between words in a flex container", async () => {
    const gap = await page.evaluate(() => {
      const splitText = Reflect.get(window, "__splitText");
      const el = document.getElementById("flex");
      if (el === null) throw new Error("missing #flex");
      const letters: HTMLElement[] = splitText(el);
      const i = letters[1]?.getBoundingClientRect();
      const t = letters[2]?.getBoundingClientRect();
      if (i === undefined || t === undefined) throw new Error("missing letters");
      return t.left - i.right;
    });

    expect(gap).toBeGreaterThan(3);
  });

  it("reads the new text once the app has replaced the node's children", async () => {
    const texts = await page.evaluate(() => {
      const splitText = Reflect.get(window, "__splitText");
      const el = document.getElementById("replaced");
      if (el === null) throw new Error("missing #replaced");
      splitText(el, { by: "words" });
      el.textContent = "New words here";
      const words: HTMLElement[] = splitText(el, { by: "words" });
      return words.map((s) => s.textContent);
    });

    expect(texts).toEqual(["New", "words", "here"]);
  });
});
