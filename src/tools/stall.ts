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
  /** The ms a call into the page may take. */
  readonly stall: number;
  /** Records where the session is; a stall error carries the last position. */
  mark(position: Position): void;
  /** Runs `run`; with no answer in `deadline` ms (default `stall`), closes the tab and throws a `StallError`. */
  call<T>(run: () => Promise<T>, deadline?: number): Promise<T>;
  /**
   * Runs a navigation: while it runs the page is asked for an answer every 250 ms, and with none for `stall` ms
   * the tab closes and a `StallError` is thrown; a page that keeps answering may take `limit` ms.
   */
  navigate<T>(run: () => Promise<T>, limit: number): Promise<T>;
  /** Closes the tab, unless a stall closed it. */
  close(): Promise<void>;
}

/** The ms between the questions a navigation asks the page. */
const HEARTBEAT_MS = 250;

/** The ms a call into the page may take when the script does not say. */
export const DEFAULT_STALL = 10_000;

/** Opens a tab and guards it; a stall closes the tab through the browser, which ends a renderer busy in script. */
export async function guardTab(
  browser: Browser,
  open: () => Promise<Page>,
  pass: string,
  given: number | undefined,
): Promise<{ readonly page: Page; readonly guard: Guard }> {
  const stall = given ?? DEFAULT_STALL;
  if (!Number.isFinite(stall) || stall <= 0)
    throw new RangeError("gerak: stall must be a number of ms above 0");
  const control = await browser.newBrowserCDPSession();
  let page: Page | undefined;
  try {
    page = await open();
    const own = await page.context().newCDPSession(page);
    const { targetInfo } = await own.send("Target.getTargetInfo");
    return { page, guard: makeGuard(control, own, targetInfo.targetId, page, pass, stall) };
  } catch (error) {
    await page?.close().catch(() => {});
    await control.detach().catch(() => {});
    throw error;
  }
}

function makeGuard(
  control: CDPSession,
  own: CDPSession,
  targetId: string,
  page: Page,
  pass: string,
  stall: number,
): Guard {
  let position: Position = {};
  let stalled: StallError | undefined;
  let closed = false;

  const end = async (): Promise<void> => {
    await control.send("Target.closeTarget", { targetId }).catch(() => {});
    await control.detach().catch(() => {});
  };

  const guard: Guard = {
    stall,
    mark(next) {
      position = next;
    },
    call<T>(run: () => Promise<T>, deadline = stall): Promise<T> {
      if (stalled !== undefined) return Promise.reject(stalled);
      const pending = run();
      return new Promise<T>((resolve, reject) => {
        let late = false;
        const timer = setTimeout(() => {
          late = true;
          const error = new StallError({ pass, ...position }, deadline);
          stalled = error;
          closed = true;
          end().then(
            () => reject(error),
            () => reject(error),
          );
        }, deadline);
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
    navigate<T>(run: () => Promise<T>, limit: number): Promise<T> {
      if (stalled !== undefined) return Promise.reject(stalled);
      const pending = run();
      return new Promise<T>((resolve, reject) => {
        let over = false;
        let asking = false;
        let answered = Date.now();
        const started = answered;
        const stop = () => {
          clearInterval(beat);
          clearTimeout(cap);
        };
        const give = (error: Error) => {
          over = true;
          stop();
          closed = true;
          if (error instanceof StallError) stalled = error;
          end().then(
            () => reject(error),
            () => reject(error),
          );
        };
        const beat = setInterval(() => {
          if (over) return;
          if (Date.now() - answered >= stall) {
            give(new StallError({ pass, ...position }, stall));
            return;
          }
          if (asking) return;
          asking = true;
          own.send("Runtime.evaluate", { expression: "1" }).then(
            () => {
              asking = false;
              answered = Date.now();
            },
            () => {
              asking = false;
              answered = Date.now();
            },
          );
        }, HEARTBEAT_MS);
        const cap = setTimeout(() => {
          if (!over)
            give(new Error(`gerak: the page took over ${Date.now() - started} ms to load`));
        }, limit);
        pending.then(
          (value) => {
            stop();
            if (!over) resolve(value);
          },
          (error: unknown) => {
            stop();
            if (!over) reject(error instanceof Error ? error : new Error(String(error)));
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
  return guard;
}
