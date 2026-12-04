import type { Browser, CDPSession, Page } from "playwright-core";

/** Where a session was when its page stopped answering. */
export interface StallWhere {
  readonly pass: string;
  readonly burst?: number;
  readonly step?: number;
  readonly kind?: string;
  readonly frame?: number;
  readonly time?: number;
}

/** The error a page that does not answer within `stall` ms ends a session with. */
export class StallError extends Error {
  readonly where: StallWhere;
  readonly stall: number;

  constructor(where: StallWhere, stall: number) {
    const parts: string[] = [];
    if (where.burst !== undefined) parts.push(`burst ${where.burst}`);
    if (where.step !== undefined)
      parts.push(`step ${where.step}${where.kind === undefined ? "" : ` (${where.kind})`}`);
    if (where.frame !== undefined) parts.push(`frame ${where.frame}`);
    if (where.time !== undefined) parts.push(`time ${Math.round(where.time)} ms`);
    super(
      `gerak: the page stopped answering for ${stall} ms in the ${where.pass} pass${parts.length === 0 ? "" : `, at ${parts.join(", ")}`}; its tab was closed`,
    );
    this.name = "StallError";
    this.where = where;
    this.stall = stall;
  }
}

/** Where a session is now; each field replaces the one before. */
export type Position = Omit<StallWhere, "pass">;

export interface Guard {
  /** Records where the session is; a stall error carries the last position. */
  mark(position: Position): void;
  /** Runs `run`; past `stall` ms plus `extraMs` without an answer, closes the tab and throws a `StallError`. */
  call<T>(run: () => Promise<T>, extraMs?: number): Promise<T>;
  /** Closes the tab, unless a stall closed it. */
  close(): Promise<void>;
}

const SETTLE_POLL_MS = 50;
const GONE_WAIT_MS = 2000;

async function rendererPids(session: CDPSession): Promise<number[]> {
  const { processInfo } = await session.send("SystemInfo.getProcessInfo");
  return processInfo.filter((info) => info.type === "renderer").map((info) => info.id);
}

/**
 * Takes the tab's target id and renderer process while the page still answers. The tab is closed
 * through the browser, which ends a renderer that is busy in script; a renderer that outlives the
 * close is killed by its process id.
 */
export async function guardTab(
  browser: Browser,
  open: () => Promise<Page>,
  pass: string,
  stall: number,
): Promise<{ readonly page: Page; readonly guard: Guard }> {
  const control = await browser.newBrowserCDPSession();
  const before = new Set(await rendererPids(control));
  const page = await open();
  const own = await page.context().newCDPSession(page);
  const { targetInfo } = await own.send("Target.getTargetInfo");
  const mine = (await rendererPids(control)).filter((pid) => !before.has(pid));
  let position: Position = {};
  let stalled: StallError | undefined;
  let closed = false;

  const end = async (): Promise<void> => {
    await control.send("Target.closeTarget", { targetId: targetInfo.targetId }).catch(() => {});
    const until = Date.now() + GONE_WAIT_MS;
    let left = mine;
    while (left.length > 0 && Date.now() < until) {
      const alive = new Set(await rendererPids(control).catch(() => []));
      left = left.filter((pid) => alive.has(pid));
      if (left.length > 0) await new Promise((r) => setTimeout(r, SETTLE_POLL_MS));
    }
    for (const pid of left) {
      try {
        process.kill(pid);
      } catch {
        // already gone
      }
    }
    await control.detach().catch(() => {});
  };

  const guard: Guard = {
    mark(next) {
      position = next;
    },
    call<T>(run: () => Promise<T>, extraMs = 0): Promise<T> {
      if (stalled !== undefined) return Promise.reject(stalled);
      const pending = run();
      return new Promise<T>((resolve, reject) => {
        let late = false;
        const timer = setTimeout(() => {
          late = true;
          stalled = new StallError({ pass, ...position }, stall);
          const error = stalled;
          closed = true;
          end().then(
            () => reject(error),
            () => reject(error),
          );
        }, stall + extraMs);
        pending.then(
          (value) => {
            clearTimeout(timer);
            if (!late) resolve(value);
          },
          (error: unknown) => {
            clearTimeout(timer);
            if (!late) reject(error instanceof Error ? error : new Error(String(error)));
          },
        );
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      await guard.call(() => page.close()).catch(() => {});
      await control.detach().catch(() => {});
    },
  };
  return { page, guard };
}
