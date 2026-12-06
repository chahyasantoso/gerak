import { describe, expect, it } from "vitest";
import { missingPlaywrightMessage } from "../../src/tools/page.ts";

describe("E74: missing playwright-core message", () => {
  it("names installed Chromium builds and their revisions when present", () => {
    const message = missingPlaywrightMessage(
      ["firefox-1495", "chromium_headless_shell-1254", "chromium-1254", "webkit-2215"],
      "/cache/ms-playwright",
    );
    expect(message).toContain("chromium-1254");
    expect(message).toContain("chromium_headless_shell-1254");
    expect(message).toContain("/cache/ms-playwright");
    expect(message).not.toContain("firefox-1495");
    expect(message).not.toContain("webkit-2215");
    expect(message).toContain("matches");
    expect(message).toContain("npx playwright-core install chromium-headless-shell");
  });

  it("tells how to install playwright-core and Chromium when none is installed", () => {
    const message = missingPlaywrightMessage(["firefox-1495", ".links"], "/cache/ms-playwright");
    expect(message).toContain("npm i -D playwright-core");
    expect(message).toContain("npx playwright-core install chromium-headless-shell");
    expect(message).not.toContain("firefox-1495");
  });
});
