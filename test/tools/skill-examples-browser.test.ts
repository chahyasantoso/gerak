import type { Page } from "playwright-core";
import { describe, expect, it } from "vitest";
import { checkPage, parseScript, serve } from "../../src/tools/index.ts";
import { launch } from "../../src/tools/page.ts";
import { examples, inProject } from "./skill-examples.ts";

/** The address an example's page is checked at, when it is not the plain one. */
const ADDRESS: Readonly<Record<string, string>> = { "3d": "index.html#coin" };

const pages = examples().filter(({ files }) => files.has("page.json"));

describe("E123: the pages in the skills run", () => {
  it.each(pages)("$page: its page checks clean and moves", async (example) => {
    const script = parseScript(example.files.get("page.json") ?? "");
    const report = await inProject(example, (folder) =>
      checkPage(folder, ADDRESS[example.page] ?? "index.html", script),
    );
    expect(report).toMatchObject({ clean: true, errors: [], jumps: [], findings: [] });
    expect(report.followed.nodes).toBe(script.follow?.length);
    expect(report.followed.moved).toBeGreaterThan(0);
  });

  it("has a page to start from, one to drag on and one that loads 3D later", () => {
    expect(pages.map(({ page }) => page).sort()).toEqual(["3d", "start", "touch"]);
  });
});

/** Of the pixels that are not `before`'s background, the share that `after` draws clearly otherwise. */
async function changedShare(page: Page, before: Buffer, after: Buffer): Promise<number> {
  return page.evaluate(
    async ([a, b]) => {
      const pixels = async (png: string): Promise<Uint8ClampedArray> => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
        if (context === null) throw new Error("no 2d context");
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      };
      const [was, is] = [await pixels(a), await pixels(b)];
      let drawn = 0;
      let changed = 0;
      for (let i = 0; i < was.length; i += 4) {
        const apart = (one: Uint8ClampedArray, j: number, two: Uint8ClampedArray, k: number) =>
          [0, 1, 2].some((c) => Math.abs((one[j + c] ?? 0) - (two[k + c] ?? 0)) > 96);
        if (apart(was, i, was, 0)) drawn += 1;
        if (apart(was, i, is, i)) changed += 1;
      }
      return drawn === 0 ? Infinity : changed / drawn;
    },
    [before.toString("base64"), after.toString("base64")] as const,
  );
}

describe("E134: a picture that stands in for 3D", () => {
  it("draws the same before and after the swap, and loads Three.js only on the first input", async () => {
    const example = pages.find(({ page }) => page === "3d");
    if (example === undefined) throw new Error("the 3d page has no example");
    await inProject(example, async (folder) => {
      const served = await serve(folder);
      const browser = await launch();
      try {
        const page = await browser.newPage({ viewport: { width: 480, height: 360 } });
        const loaded: string[] = [];
        page.on("request", (request) => loaded.push(request.url()));
        await page.goto(new URL("index.html", served.url).href, { waitUntil: "networkidle" });
        await page.waitForTimeout(600);
        const before = await page.locator("#wrap").screenshot();
        expect(loaded.filter((url) => url.includes("three"))).toEqual([]);

        await page.mouse.click(5, 5);
        await page.waitForFunction(() => document.getElementById("picture")?.hidden === true);
        const after = await page.locator("#wrap").screenshot();
        expect(loaded.some((url) => url.includes("three"))).toBe(true);
        expect(await changedShare(page, before, after)).toBeLessThan(0.01);

        await page.getByText("Go").click();
        await page.waitForTimeout(700);
        const moved = await page.locator("#wrap").screenshot();
        expect(await changedShare(page, before, moved)).toBeGreaterThan(0.5);
      } finally {
        await browser.close();
        await served.close();
      }
    });
  });
});
