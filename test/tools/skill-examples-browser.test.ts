import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { examples, inProject } from "./skill-examples.ts";

const pages = examples().filter(({ files }) => files.has("page.json"));

describe("E123: the pages in the skills run", () => {
  it.each(pages)("$page: its page checks clean and moves", async (example) => {
    const script = parseScript(example.files.get("page.json") ?? "");
    const report = await inProject(example, (folder) => checkPage(folder, "index.html", script));
    expect(report).toMatchObject({ clean: true, errors: [], jumps: [], findings: [] });
    expect(report.followed.nodes).toBe(script.follow?.length);
    expect(report.followed.moved).toBeGreaterThan(0);
  });

  it("has a page to start from and one to drag on", () => {
    expect(pages.map(({ page }) => page).sort()).toEqual(["start", "touch"]);
  });
});
