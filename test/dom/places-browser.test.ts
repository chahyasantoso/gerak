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
      { "imports": { "gerak": "/core/index.js", "gerak/dom": "/dom/index.js" } }
    </script>
  </head>
  <body>
    <div id="parent1"><div id="a"></div><div id="b"></div><div id="c"></div></div>
    <div id="parent2"><div id="d"></div><div id="e"></div></div>
    <script type="module">
      import { createDomWriter } from "gerak/dom";
      window.__createDomWriter = createDomWriter;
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
  page = await browser.newPage();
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

describe("E83/E84: DOM writer kept places and dispose", () => {
  it("restores kept siblings in original order regardless of restore order and removes placeholders", async () => {
    const result = await page.evaluate(() => {
      const createDomWriter = Reflect.get(window, "__createDomWriter");
      const readersBefore = Array.isArray(Reflect.get(window, "__gerakReaders"))
        ? Reflect.get(window, "__gerakReaders").length
        : 0;
      const writer = createDomWriter();
      const readersDuring = Reflect.get(window, "__gerakReaders").length;

      const parent1 = document.getElementById("parent1")!;
      const parent2 = document.getElementById("parent2")!;
      const a = document.getElementById("a")!;
      const b = document.getElementById("b")!;
      const c = document.getElementById("c")!;
      const d = document.getElementById("d")!;
      const e = document.getElementById("e")!;

      writer.write(a, { x: 1 });
      writer.write(b, { x: 2 });
      writer.write(c, { x: 3 });
      writer.write(d, { x: 4 });
      writer.write(e, { x: 5 });

      writer.detach(b, { keep: true });
      writer.detach(a, { keep: true });
      const bConnectedWhileKept = b.isConnected;
      const aConnectedWhileKept = a.isConnected;
      const commentsWhileKept = [...parent1.childNodes].filter(
        (n) => n.nodeType === Node.COMMENT_NODE,
      ).length;

      writer.write(b, { x: 20 });
      writer.write(a, { x: 10 });
      const orderAfterRestore = [...parent1.children].map((el) => el.id);
      const commentsAfterRestore = [...parent1.childNodes].filter(
        (n) => n.nodeType === Node.COMMENT_NODE,
      ).length;

      // Keep d then detach without keep: removes comment placeholder.
      writer.detach(d, { keep: true });
      const commentsAfterKeepD = [...parent2.childNodes].filter(
        (n) => n.nodeType === Node.COMMENT_NODE,
      ).length;
      writer.detach(d);
      const commentsAfterPlainDetachD = [...parent2.childNodes].filter(
        (n) => n.nodeType === Node.COMMENT_NODE,
      ).length;
      const dConnectedAfterPlainDetach = d.isConnected;

      // Plain detach of never-kept node e removes it.
      writer.detach(e);
      const eConnectedAfterPlainDetach = e.isConnected;

      // Keep c, then dispose: placeholder removed, reader removed, write throws.
      writer.detach(c, { keep: true });
      writer.dispose();
      const commentsAfterDispose = [...parent1.childNodes, ...parent2.childNodes].filter(
        (n) => n.nodeType === Node.COMMENT_NODE,
      ).length;
      const readersAfter = Reflect.get(window, "__gerakReaders").length;
      let writeError = "";
      try {
        writer.write(a, { x: 99 });
      } catch (err) {
        writeError = err instanceof Error ? err.message : String(err);
      }

      return {
        readersBefore,
        readersDuring,
        readersAfter,
        bConnectedWhileKept,
        aConnectedWhileKept,
        commentsWhileKept,
        orderAfterRestore,
        commentsAfterRestore,
        commentsAfterKeepD,
        commentsAfterPlainDetachD,
        dConnectedAfterPlainDetach,
        eConnectedAfterPlainDetach,
        commentsAfterDispose,
        writeError,
      };
    });

    expect(result.readersDuring).toBe(result.readersBefore + 1);
    expect(result.bConnectedWhileKept).toBe(false);
    expect(result.aConnectedWhileKept).toBe(false);
    expect(result.commentsWhileKept).toBe(2);
    expect(result.orderAfterRestore).toEqual(["a", "b", "c"]);
    expect(result.commentsAfterRestore).toBe(0);
    expect(result.commentsAfterKeepD).toBe(1);
    expect(result.commentsAfterPlainDetachD).toBe(0);
    expect(result.dConnectedAfterPlainDetach).toBe(false);
    expect(result.eConnectedAfterPlainDetach).toBe(false);
    expect(result.commentsAfterDispose).toBe(0);
    expect(result.readersAfter).toBe(result.readersBefore);
    expect(result.writeError).toBe("gerak: write after dispose");
  });
});
