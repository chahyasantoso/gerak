declare global {
  interface Window {
    __gerakReady?: Promise<unknown>[];
  }
}

/** Registers a readiness promise on `window.__gerakReady` so tools wait for it before frame 0. */
export function ready(promise: Promise<unknown>): void {
  if (window.__gerakReady === undefined) {
    window.__gerakReady = [];
  }
  window.__gerakReady.push(promise);
}
