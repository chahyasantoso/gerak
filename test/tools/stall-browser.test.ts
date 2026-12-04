import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./fixtures.ts";
import { checkPage, parseScript, renderPage, replayPage } from "../../src/tools/index.ts";
import { launch, virtualSession } from "../../src/tools/page.ts";
import { StallError } from "../../src/tools/stall.ts";

const STALL = 2000;
const WITHIN = STALL + 5000;
// A command also launches Chromium, which a busy machine slows.
const COMMAND_WITHIN = WITHIN + 5000;
const TEST_MS = 40_000;

function script(extra: Record<string, unknown> = {}) {
  return parseScript(
    JSON.stringify({
      track: "[data-box]",
      name: "data-box",
      bursts: [[["#boom", 100]]],
      settle: 300,
      stall: STALL,
      ...extra,
    }),
  );
}

const page = (spin: string) => `test/tools/pages/stall.html?spin=${spin}`;

async function timed<T>(run: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const started = Date.now();
  const value = await run();
  return { value, ms: Date.now() - started };
}

async function openTabs(browser: Awaited<ReturnType<typeof launch>>) {
  const control = await browser.newBrowserCDPSession();
  const { processInfo } = await control.send("SystemInfo.getProcessInfo");
  await control.detach();
  return {
    renderers: processInfo.filter((info) => info.type === "renderer").length,
    pages: browser.contexts().flatMap((context) => context.pages()).length,
  };
}

// The renderer ends with the close; a short poll allows the browser to report it.
async function tabsGone(browser: Awaited<ReturnType<typeof launch>>) {
  let seen = await openTabs(browser);
  for (let i = 0; i < 10 && (seen.renderers > 0 || seen.pages > 0); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    seen = await openTabs(browser);
  }
  return seen;
}

describe("E71: a page that stops answering", () => {
  it(
    "ends check not clean, naming the pass, burst, step and time",
    async () => {
      const { value: report, ms } = await timed(() => checkPage(ROOT, page("click"), script()));

      expect(ms).toBeLessThan(COMMAND_WITHIN);
      expect(report.clean).toBe(false);
      expect(report.errors).toHaveLength(1);
      expect(report.errors[0]).toMatch(
        new RegExp(
          `stopped answering for ${STALL} ms in the (overlapping pass, at burst 0, step 0 \\(click\\), time 100 ms|slow pass, at burst 0, step 0 \\(click\\), time 300 ms)`,
        ),
      );
    },
    TEST_MS,
  );

  it(
    "ends replay not the same, with the same error",
    async () => {
      const { value: report, ms } = await timed(() => replayPage(ROOT, page("click"), script()));

      expect(ms).toBeLessThan(COMMAND_WITHIN);
      expect(report.same).toBe(false);
      expect(report.differences).toHaveLength(1);
      expect(report.differences[0]).toMatch(
        /in the overlapping pass, at burst 0, step 0 \(click\), time 100 ms/,
      );
    },
    TEST_MS,
  );

  it(
    "ends render with an error naming the frame and time",
    async () => {
      const out = await mkdtemp(join(tmpdir(), "gerak-stall-"));
      try {
        const { value: error, ms } = await timed(() =>
          renderPage(ROOT, page("time"), {
            ms: 1000,
            fps: 10,
            out,
            width: 160,
            height: 90,
            stall: STALL,
          }).then(
            () => undefined,
            (caught: unknown) => caught,
          ),
        );

        expect(ms).toBeLessThan(COMMAND_WITHIN);
        expect(error).toBeInstanceOf(StallError);
        expect(String(error instanceof Error ? error.message : error)).toMatch(
          /in the render pass, at frame 4, time 400 ms/,
        );
      } finally {
        await rm(out, { recursive: true, force: true });
      }
    },
    TEST_MS,
  );

  it(
    "exits the bin render with a nonzero code and the error",
    async () => {
      const out = await mkdtemp(join(tmpdir(), "gerak-stall-bin-"));
      try {
        const run = spawnSync(
          process.execPath,
          [
            join(ROOT, "dist/tools/bin.js"),
            "render",
            ROOT,
            page("time"),
            "--ms",
            "1000",
            "--fps",
            "10",
            "--size",
            "160x90",
            "--out",
            out,
            "--stall",
            String(STALL),
          ],
          { encoding: "utf8", timeout: COMMAND_WITHIN + 10_000 },
        );

        expect(run.status).toBe(1);
        expect(run.stderr).toContain("stopped answering");
      } finally {
        await rm(out, { recursive: true, force: true });
      }
    },
    TEST_MS,
  );

  it(
    "leaves no tab and no renderer after a stalled session",
    async () => {
      const { serve } = await import("../../src/tools/serve.ts");
      const served = await serve(ROOT);
      const browser = await launch("software");
      try {
        const before = await openTabs(browser);
        const url = new URL(page("click"), served.url).href;
        const started = Date.now();
        const error = await virtualSession(browser, url, script(), 60).then(
          () => undefined,
          (caught: unknown) => caught,
        );
        const ms = Date.now() - started;
        const after = await tabsGone(browser);

        expect(error).toBeInstanceOf(StallError);
        expect(ms).toBeLessThan(WITHIN);
        expect(before).toEqual({ renderers: 0, pages: 0 });
        expect(after).toEqual({ renderers: 0, pages: 0 });
        await expect(
          virtualSession(browser, url, { ...script(), stall: 0 }, 60),
        ).rejects.toBeInstanceOf(RangeError);
        expect(await tabsGone(browser)).toEqual({ renderers: 0, pages: 0 });
      } finally {
        await browser.close();
        await served.close();
      }
    },
    TEST_MS,
  );

  it(
    "reports the stall when only one of the parallel passes spins",
    async () => {
      const slowOnly = script({ bursts: [[{ click: "#boom", after: 100 }]] });
      const report = await checkPage(ROOT, page("late"), slowOnly);

      expect(report.clean).toBe(false);
      expect(report.errors).toHaveLength(1);
      expect(report.errors[0]).toMatch(
        /in the slow pass, at burst 0, step 0 \(click\), time 300 ms/,
      );
    },
    TEST_MS,
  );

  it(
    "ends a page that spins while loading as a stall, not a navigation timeout",
    async () => {
      const { value: report, ms } = await timed(() => checkPage(ROOT, page("load"), script()));

      expect(ms).toBeLessThan(COMMAND_WITHIN);
      expect(report.clean).toBe(false);
      expect(report.errors[0]).toMatch(new RegExp(`stopped answering for ${STALL} ms`));
    },
    TEST_MS,
  );

  it(
    "loads a page whose load waits on the network longer than stall",
    async () => {
      const slow = createServer((_request, response) => {
        setTimeout(() => {
          response.writeHead(200, {
            "content-type": "text/javascript",
            "access-control-allow-origin": "*",
          });
          response.end("");
        }, 3 * STALL);
      });
      await new Promise<void>((done) => slow.listen(0, "127.0.0.1", done));
      try {
        const address = slow.address();
        if (address === null || typeof address === "string") throw new Error("no port");
        const late = encodeURIComponent(`http://127.0.0.1:${address.port}/late.js`);
        const { value: report, ms } = await timed(() =>
          checkPage(ROOT, `${page("none")}&late=${late}`, script()),
        );

        expect(ms).toBeGreaterThan(3 * STALL);
        expect(report.errors).toEqual([]);
        expect(report.clean).toBe(true);
      } finally {
        slow.closeAllConnections();
        await new Promise<void>((done) => slow.close(() => done()));
      }
    },
    TEST_MS,
  );

  it(
    "leaves a page that answers alone, and a check after a stalled one runs clean",
    async () => {
      const clicked = await checkPage(ROOT, page("none"), script());
      const stalled = await checkPage(ROOT, page("click"), script());
      const again = await checkPage(ROOT, page("none"), script());

      expect(clicked.errors).toEqual([]);
      expect(clicked.clean).toBe(true);
      expect(stalled.clean).toBe(false);
      expect(again.errors).toEqual([]);
      expect(again.clean).toBe(true);
    },
    TEST_MS,
  );
});
