import type { Browser, CDPSession, Page } from "playwright-core";

/** A click script: which elements to follow, and bursts of clicks, each followed by a settle. */
export interface Script {
  /** Selector of the elements to follow, such as `[data-cookie]`. */
  readonly track: string;
  /** Attribute naming each followed element; elements with the same value are the same one. */
  readonly name: string;
  /** Attribute an element carries while it leaves; its jumps are reported apart. */
  readonly leaving?: string;
  /** Each burst is a list of [selector to click, ms after the previous click]. */
  readonly bursts: readonly (readonly (readonly [string, number])[])[];
  /** ms to wait after each burst; default 2500. */
  readonly settle?: number;
  /** A move above this many px between two frames is a jump; default 40. */
  readonly jump?: number;
  /** Settled places further apart than this many px differ; default 8. */
  readonly near?: number;
}

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly leaving: boolean;
}

/** Where each followed element's centre is, by its name. */
export type Seen = Record<string, Place>;

export interface Frame {
  readonly t: number;
  readonly seen: Seen;
}

export interface Session {
  readonly frames: readonly Frame[];
  readonly settled: readonly Seen[];
  readonly errors: readonly string[];
}

const DETERMINISTIC_ARGS = [
  "--deterministic-mode",
  "--enable-begin-frame-control",
  "--disable-gpu",
] as const;

export async function launch(deterministic = false): Promise<Browser> {
  let loaded: typeof import("playwright-core");
  try {
    loaded = await import("playwright-core");
  } catch {
    throw new Error(
      "gerak: the tools need playwright-core; install it with `npm i -D playwright-core`",
    );
  }
  return deterministic
    ? loaded.chromium.launch({ args: [...DETERMINISTIC_ARGS] })
    : loaded.chromium.launch();
}

/** Replaces the page's clock: `performance.now()` reads a time the tool sets, and an animation
 * frame runs only when the tool draws one. */
export const VIRTUAL_TIME = `(() => {
  let now = 0;
  let queue = [];
  let id = 0;
  const cancelled = new Set();
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => { id += 1; queue.push({ id, callback }); return id; };
  window.cancelAnimationFrame = (handle) => { cancelled.add(handle); };
  window.__gerakTime = (to, draw) => {
    now = to;
    if (!draw) return;
    const ready = queue;
    queue = [];
    for (const entry of ready) {
      if (cancelled.delete(entry.id)) continue;
      try { entry.callback(now); } catch (error) { setTimeout(() => { throw error; }); }
    }
  };
})();`;

/** Gives the page `__gerakRead(track, name, leaving)`, the followed elements' centres, and
 * `__gerakFollow(...)`, which reads once per frame, after its animation callbacks, stamped when read. */
const READ = `(() => {
  const read = (track, name, leaving) => {
    const seen = {};
    for (const element of document.querySelectorAll(track)) {
      const box = element.getBoundingClientRect();
      let shown = box.width > 0 && box.height > 0;
      for (let node = element; shown && node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) < 0.05)
          shown = false;
      }
      const key = element.getAttribute(name);
      if (shown && key !== null)
        seen[key] = { x: box.x + box.width / 2, y: box.y + box.height / 2,
          leaving: Boolean(leaving) && element.hasAttribute(leaving) };
    }
    return seen;
  };
  window.__gerakRead = read;
  window.__gerakFrames = [];
  window.__gerakFollow = (track, name, leaving) => {
    const tick = () => {
      setTimeout(() => window.__gerakFrames.push({ t: performance.now(), seen: read(track, name, leaving) }), 0);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
})();`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toSeen(value: unknown): Seen {
  const seen: Seen = {};
  if (!isRecord(value)) return seen;
  for (const [name, place] of Object.entries(value)) {
    if (!isRecord(place)) continue;
    const { x, y, leaving } = place;
    if (typeof x === "number" && typeof y === "number")
      seen[name] = { x, y, leaving: leaving === true };
  }
  return seen;
}

function toFrames(value: unknown): Frame[] {
  if (!Array.isArray(value)) return [];
  const frames: Frame[] = [];
  for (const entry of value)
    if (isRecord(entry) && typeof entry.t === "number")
      frames.push({ t: entry.t, seen: toSeen(entry.seen) });
  return frames;
}

/** Calls a function the init scripts put on the page's window, with JSON arguments. */
function callPage(page: Page, name: string, args: readonly unknown[]): Promise<unknown> {
  return page.evaluate(
    ({ name, args }) => {
      const found: unknown = Reflect.get(window, name);
      return typeof found === "function" ? Reflect.apply(found, window, args) : undefined;
    },
    { name, args },
  );
}

async function readSeen(page: Page, script: Script): Promise<Seen> {
  return toSeen(await callPage(page, "__gerakRead", [script.track, script.name, script.leaving]));
}

export interface Jump {
  readonly name: string;
  readonly px: number;
  readonly at: number;
  readonly leaving: boolean;
}

/** Every move of a followed element above `limit` px between two neighbouring frames; a frame later
 * than 1/60 s allows that many times the limit, so a slow frame is not a jump. */
export function jumps(frames: readonly Frame[], limit: number): Jump[] {
  const found: Jump[] = [];
  for (let i = 1; i < frames.length; i += 1) {
    const before = frames[i - 1];
    const after = frames[i];
    if (before === undefined || after === undefined) continue;
    const allowed = limit * Math.max(1, (after.t - before.t) / (1000 / 60));
    for (const [name, now] of Object.entries(after.seen)) {
      const was = before.seen[name];
      if (was === undefined) continue;
      const px = Math.hypot(now.x - was.x, now.y - was.y);
      if (px > allowed)
        found.push({ name, px: Math.round(px), at: Math.round(after.t), leaving: now.leaving });
    }
  }
  return found;
}

/** What differs between two readings: missing, extra, or further apart than `near` px. */
export function differences(got: Seen, want: Seen, near: number): string[] {
  const found: string[] = [];
  for (const [name, place] of Object.entries(want)) {
    const there = got[name];
    if (there === undefined) found.push(`${name} is missing`);
    else {
      const off = Math.hypot(there.x - place.x, there.y - place.y);
      if (off > near) found.push(`${name} is ${Math.round(off)} px off`);
    }
  }
  for (const name of Object.keys(got)) if (want[name] === undefined) found.push(`${name} is extra`);
  return found;
}

async function open(browser: Browser, url: string, virtual: boolean): Promise<[Page, string[]]> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  if (virtual) await page.addInitScript(VIRTUAL_TIME);
  await page.addInitScript(READ);
  await loaded(page, url);
  return [page, errors];
}

/** Opens the page and waits until its network is quiet and its fonts are ready. */
async function loaded(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** The centre of each element the script clicks. */
async function targets(
  page: Page,
  script: Script,
): Promise<Map<string, readonly [number, number]>> {
  const centres = new Map<string, readonly [number, number]>();
  for (const burst of script.bursts)
    for (const [selector] of burst) {
      if (centres.has(selector)) continue;
      const box = await page.locator(selector).first().boundingBox();
      if (box === null) throw new Error(`gerak: nothing to click at ${selector}`);
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const view = page.viewportSize();
      if (view !== null && (x < 0 || y < 0 || x > view.width || y > view.height))
        throw new Error(`gerak: ${selector} is outside the ${view.width}x${view.height} page`);
      centres.set(selector, [x, y]);
    }
  return centres;
}

/** Plays the script in real time, reading the followed elements on every animation frame; `slow`
 * spaces every click by the settle time, so nothing overlaps. */
export async function realSession(
  browser: Browser,
  url: string,
  script: Script,
  slow: boolean,
): Promise<Session> {
  const [page, errors] = await open(browser, url, false);
  try {
    await callPage(page, "__gerakFollow", [script.track, script.name, script.leaving]);
    await page.waitForTimeout(1000);
    const centres = await targets(page, script);
    const settle = script.settle ?? 2500;
    const settled: Seen[] = [];
    for (const burst of script.bursts) {
      for (const [selector, wait] of burst) {
        await page.waitForTimeout(slow && wait > 0 ? settle : wait);
        const centre = centres.get(selector);
        if (centre !== undefined) await page.mouse.click(centre[0], centre[1]);
      }
      await page.waitForTimeout(settle);
      settled.push(await readSeen(page, script));
    }
    const frames = toFrames(await page.evaluate(() => Reflect.get(window, "__gerakFrames")));
    return { frames, settled, errors };
  } finally {
    await page.close();
  }
}

/** Plays the script on virtual time: a frame every `1000 / fps` ms, each click at its own time
 * between frames, and the followed elements read after every frame. */
export async function virtualSession(
  browser: Browser,
  url: string,
  script: Script,
  fps: number,
): Promise<Session> {
  const [page, errors] = await open(browser, url, true);
  try {
    const centres = await targets(page, script);
    const frames: Frame[] = [];
    const settled: Seen[] = [];
    const step = 1000 / fps;
    let drawn = 0;
    const drawUntil = async (time: number): Promise<void> => {
      let end = drawn;
      while ((end + 1) * step <= time + 1e-6) end += 1;
      if (end <= drawn) return;
      const start = drawn + 1;
      drawn = end;
      const raw: unknown = await page.evaluate(
        ({ start, end, step, track, name, leaving }) => {
          const timeFn: unknown = Reflect.get(window, "__gerakTime");
          const readFn: unknown = Reflect.get(window, "__gerakRead");
          if (typeof timeFn !== "function" || typeof readFn !== "function") return [];
          const batch: { t: number; seen: unknown }[] = [];
          for (let i = start; i <= end; i += 1) {
            const t = i * step;
            Reflect.apply(timeFn, window, [t, true]);
            batch.push({ t, seen: Reflect.apply(readFn, window, [track, name, leaving]) });
          }
          return batch;
        },
        { start, end, step, track: script.track, name: script.name, leaving: script.leaving },
      );
      frames.push(...toFrames(raw));
    };
    const settle = script.settle ?? 2500;
    let clickAt = 0;
    for (const burst of script.bursts) {
      for (const [selector, wait] of burst) {
        clickAt += wait;
        await drawUntil(clickAt);
        await callPage(page, "__gerakTime", [clickAt, false]);
        const centre = centres.get(selector);
        if (centre !== undefined) await page.mouse.click(centre[0], centre[1]);
      }
      clickAt += settle;
      await drawUntil(clickAt);
      settled.push(await readSeen(page, script));
    }
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
    return { frames, settled, errors };
  } finally {
    await page.close();
  }
}

/** How many frames virtual time draws over `ms` at `fps`, inclusive of frame 0. */
export function frameCount(ms: number, fps: number): number {
  return Math.floor((ms * fps) / 1000) + 1;
}

async function warmupFrame(cdp: CDPSession, interval: number): Promise<void> {
  await cdp.send("HeadlessExperimental.beginFrame", {
    frameTimeTicks: 500,
    interval,
    noDisplayUpdates: true,
  });
}

/** Advances one deterministic compositor frame and returns its PNG bytes. */
async function captureFrame(
  cdp: CDPSession,
  frameTimeTicks: number,
  interval: number,
  previous?: Buffer,
): Promise<Buffer> {
  const first = await cdp.send("HeadlessExperimental.beginFrame", {
    frameTimeTicks,
    interval,
    screenshot: { format: "png" },
  });
  if (first.screenshotData !== undefined) return Buffer.from(first.screenshotData, "base64");
  if (previous !== undefined) return previous;
  const retry = await cdp.send("HeadlessExperimental.beginFrame", {
    frameTimeTicks: frameTimeTicks + interval / 2,
    interval,
    screenshot: { format: "png" },
  });
  if (retry.screenshotData !== undefined) return Buffer.from(retry.screenshotData, "base64");
  throw new Error("gerak: browser produced no screenshot for frame");
}

/** Draws the page on virtual time at `fps` for `ms`, handing each frame's screenshot to `keep`. */
export async function render(
  browser: Browser,
  url: string,
  options: {
    readonly ms: number;
    readonly fps: number;
    readonly width: number;
    readonly height: number;
  },
  keep: (index: number, png: Buffer) => Promise<void>,
): Promise<{ readonly frames: number; readonly errors: readonly string[] }> {
  const page = await browser.newPage({
    viewport: { width: options.width, height: options.height },
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  try {
    await page.addInitScript(VIRTUAL_TIME);
    await loaded(page, url);
    const cdp = await page.context().newCDPSession(page);
    const interval = 1000 / options.fps;
    await warmupFrame(cdp, interval);
    const count = frameCount(options.ms, options.fps);
    let previous: Buffer | undefined;
    for (let index = 0; index < count; index += 1) {
      const ms = (index * 1000) / options.fps;
      await callPage(page, "__gerakTime", [ms, true]);
      const png = await captureFrame(cdp, 1000 + ms, interval, previous);
      previous = png;
      await keep(index, png);
    }
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
    return { frames: count, errors };
  } finally {
    await page.close();
  }
}

/** Combines sampled frame screenshots into one labelled PNG grid. */
export async function contactSheet(
  browser: Browser,
  tiles: readonly { readonly index: number; readonly ms: number; readonly png: Buffer }[],
  width: number,
  height: number,
): Promise<Buffer> {
  if (!(width > 0 && height > 0))
    throw new RangeError("gerak: contactSheet width and height must be above 0");
  const cols = Math.min(3, Math.max(1, tiles.length));
  const tileW = 420;
  const tileH = Math.max(80, Math.round((tileW * height) / width));
  const sheetW = cols * (tileW + 12) + 12;
  const cells = tiles
    .map(
      (tile) =>
        `<div class="cell"><div class="label">frame-${String(tile.index).padStart(5, "0")} · ${tile.ms} ms</div><img src="data:image/png;base64,${tile.png.toString("base64")}" width="${tileW}" height="${tileH}" /></div>`,
    )
    .join("");
  const html = `<!doctype html><html><head><style>body{margin:0;background:#0b1120;color:#e2e8f0;font:12px/1.4 monospace}.grid{display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:12px;padding:12px;width:max-content}.cell{display:flex;flex-direction:column;gap:4px}.label{white-space:nowrap}img{display:block;object-fit:contain;background:#020617;outline:1px solid #334155}</style></head><body><div class="grid">${cells}</div></body></html>`;
  const page = await browser.newPage({
    viewport: { width: sheetW, height: 800 },
  });
  try {
    await page.setContent(html);
    await page.evaluate(() =>
      Promise.all([...document.images].map((img) => img.decode().catch(() => undefined))),
    );
    const sheetH = await page.evaluate(() =>
      Math.max(1, Math.ceil(document.documentElement.scrollHeight)),
    );
    await page.setViewportSize({ width: sheetW, height: sheetH });
    const cdp = await page.context().newCDPSession(page);
    await warmupFrame(cdp, 1000 / 60);
    return await captureFrame(cdp, 1000, 1000 / 60);
  } finally {
    await page.close();
  }
}
