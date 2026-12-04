import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { ROOT } from "./fixtures.ts";

const NOT_MOVED = "no followed node moved: clean would only mean no page errors";

function scrolled(follow: readonly string[]) {
  return parseScript(JSON.stringify({ follow, bursts: [[{ scroll: 1, ms: 500 }]], settle: 600 }));
}

describe("E59: check errs when it follows nothing or nothing it follows moves", () => {
  it("names the selector and the names when nothing matches in any frame", async () => {
    const script = parseScript(
      JSON.stringify({
        track: "[data-none]",
        name: "data-none",
        follow: ["ghost"],
        bursts: [[{ scroll: 1, ms: 200 }]],
        settle: 200,
      }),
    );
    const report = await checkPage(ROOT, "test/tools/pages/coverage.html", script);

    expect(report.errors).toEqual([
      "nothing followed: track selector `[data-none]` and follow name `ghost` matched no node in any frame",
    ]);
    expect(report.clean).toBe(false);
  });

  it("errs when the followed nodes only scroll with the page", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/coverage.html",
      scrolled(["flow", "pinned"]),
    );

    expect(report.followed.nodes).toBe(2);
    expect(report.followed.moved).toBe(0);
    expect(report.errors).toEqual([NOT_MOVED]);
    expect(report.clean).toBe(false);
  });

  it("is clean when a writer moves one followed node", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/coverage.html?move",
      scrolled(["flow", "pinned"]),
    );

    expect(report.followed.moved).toBeGreaterThanOrEqual(1);
    expect(report.errors).toEqual([]);
    expect(report.clean).toBe(true);
  });

  it("names only the follow name that never matches", async () => {
    const report = await checkPage(
      ROOT,
      "test/tools/pages/coverage.html?move",
      scrolled(["pinned", "octopus"]),
    );

    expect(report.errors).toEqual(["follow name `octopus` matched no node in any frame"]);
    expect(report.clean).toBe(false);
  });
});
