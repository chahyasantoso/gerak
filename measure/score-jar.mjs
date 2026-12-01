// usage: node score-jar.mjs <arm folder> <page path>
// Serves the arm with its own vite, replays one click script slowly (reference) and fast (overlapping).
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [armDir, pagePath] = process.argv.slice(2);
const req = createRequire(join(armDir, "package.json"));
const load = async (n) => import(pathToFileURL(req.resolve(n)).href);
const { createServer } = await load("vite");
const pw = await load("playwright-core");
const chromium = pw.chromium ?? pw.default.chromium;

// [button, ms after the previous click of the same burst]; each burst is followed by a settle
const BURSTS = [
  [
    ["add", 0],
    ["add", 80],
    ["add", 80],
  ],
  [
    ["add", 0],
    ["remove", 120],
  ],
  [
    ["add", 0],
    ["add", 90],
    ["remove", 90],
  ],
  [
    ["seal", 0],
    ["add", 100],
  ],
  [["seal", 0]],
  [
    ["add", 0],
    ["add", 50],
    ["add", 50],
    ["add", 50],
    ["add", 50],
  ],
  [
    ["remove", 0],
    ["remove", 70],
    ["add", 70],
  ],
  [
    ["remove", 0],
    ["add", 60],
    ["remove", 60],
    ["add", 60],
  ],
  [
    ["remove", 0],
    ["remove", 60],
    ["remove", 60],
  ],
];
const SETTLE = 3000;

const server = await createServer({ root: armDir, logLevel: "silent", server: { port: 0 } });
await server.listen();
const url = new URL(pagePath, server.resolvedUrls.local[0]).href;
const browser = await chromium.launch();

async function session(slow) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const at = {};
  for (const id of ["add", "remove", "seal"]) {
    const box = await page.locator("#" + id).boundingBox();
    at[id] = [box.x + box.width / 2, box.y + box.height / 2];
  }
  await page.evaluate(() => {
    const w = window;
    w.__frames = [];
    const read = () => {
      const seen = {};
      for (const el of document.querySelectorAll("[data-cookie]")) {
        const r = el.getBoundingClientRect();
        let shown = r.width > 0 && r.height > 0;
        for (let n = el; shown && n instanceof Element; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.05)
            shown = false;
        }
        if (shown)
          seen[el.dataset.cookie] = {
            x: r.x + r.width / 2,
            y: r.y + r.height / 2,
            leaving: el.hasAttribute("data-leaving"),
          };
      }
      return seen;
    };
    w.__read = read;
    const tick = (t) => {
      w.__frames.push({ t, seen: read() });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const settled = [];
  for (const burst of BURSTS) {
    for (const [button, wait] of burst) {
      await page.waitForTimeout(slow && wait > 0 ? SETTLE : wait);
      await page.mouse.click(...at[button]);
    }
    await page.waitForTimeout(SETTLE);
    settled.push(await page.evaluate(() => window.__read()));
  }
  const frames = await page.evaluate(() => window.__frames);
  await page.close();
  return { settled, frames, errors };
}

// the model: which serials are in the jar after each burst
function expected() {
  const jar = [];
  let next = 1;
  let sealed = false;
  return BURSTS.map((burst) => {
    for (const [button] of burst) {
      if (button === "seal") sealed = !sealed;
      if (button === "add" && !sealed && jar.length < 6) jar.push(next++);
      if (button === "remove" && !sealed) jar.pop();
    }
    return [...jar];
  });
}

function jumps(frames) {
  const found = [];
  for (let i = 1; i < frames.length; i++)
    for (const [id, now] of Object.entries(frames[i].seen)) {
      const was = frames[i - 1].seen[id];
      if (!was) continue;
      const d = Math.hypot(now.x - was.x, now.y - was.y);
      if (d > 40)
        found.push({
          id,
          px: Math.round(d),
          dt: Math.round(frames[i].t - frames[i - 1].t),
          ms: Math.round(frames[i].t - frames[0].t),
          leaving: now.leaving,
        });
    }
  return found;
}

try {
  const reference = await session(true);
  const fast = await session(false);
  const model = expected();
  const check = (run, ref) =>
    model.flatMap((jar, burst) => {
      const seen = run.settled[burst];
      const staying = Object.keys(seen)
        .map(Number)
        .sort((a, b) => a - b);
      const bad = [];
      if (JSON.stringify(staying) !== JSON.stringify(jar))
        bad.push({ burst, want: jar.join(","), got: staying.join(",") });
      for (const id of jar) {
        const here = seen[id];
        if (!here) continue;
        const there = ref?.settled[burst][id];
        if (there && Math.hypot(here.x - there.x, here.y - there.y) > 8)
          bad.push({
            burst,
            id,
            offBy: Math.round(Math.hypot(here.x - there.x, here.y - there.y)),
          });
        for (const other of jar)
          if (
            other > id &&
            seen[other] &&
            Math.hypot(here.x - seen[other].x, here.y - seen[other].y) < 12
          )
            bad.push({ burst, id, stackedOn: other });
      }
      return bad;
    });
  const report = (name, run, ref) => {
    const j = jumps(run.frames);
    const dts = run.frames.slice(1).map((f, i) => f.t - run.frames[i].t);
    console.log(
      JSON.stringify({
        session: name,
        frames: run.frames.length,
        slowFrames: dts.filter((d) => d > 25).length,
        pageErrors: run.errors,
        slotDefects: check(run, ref),
        jumps: j.length,
        jumpsStaying: j.filter((x) => !x.leaving).length,
        cookiesThatJumped: [...new Set(j.map((x) => x.id))],
        worst: j.sort((a, b) => b.px - a.px).slice(0, 12),
      }),
    );
  };
  report("reference-slow", reference);
  report("overlapping", fast, reference);
} catch (error) {
  console.error(String(error.stack ?? error));
  process.exitCode = 1;
} finally {
  await browser.close();
  await Promise.race([server.close(), new Promise((r) => setTimeout(r, 3000))]);
  await new Promise((r) => process.stdout.write("", r));
  process.exit(process.exitCode ?? 0);
}
