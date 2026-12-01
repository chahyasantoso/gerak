import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

export interface Served {
  readonly url: string;
  close(): Promise<void>;
}

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".wasm": "application/wasm",
};

/** Serves `root` over http on a free port: with the folder's own Vite when it has one, so bare
 * imports resolve, and as plain files otherwise. */
export async function serve(root: string): Promise<Served> {
  const vite = await viteOf(root);
  if (vite !== undefined) return vite;
  const base = resolve(root);
  const server = createServer((request, response) => {
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url ?? "/", "http://local").pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    let file = normalize(join(base, path));
    if (file !== base && !file.startsWith(base + sep)) {
      response.writeHead(403).end();
      return;
    }
    try {
      if (statSync(file).isDirectory()) file = join(file, "index.html");
      statSync(file);
    } catch {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    const stream = createReadStream(file);
    stream.on("error", () => response.destroy());
    stream.pipe(response);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${portOf(server.address())}/`,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

function portOf(address: AddressInfo | string | null): number {
  if (address === null || typeof address === "string")
    throw new Error("gerak: the page server is not listening on a port");
  return address.port;
}

/** Calls `object[name](...args)` and awaits it; throws when it is not a method. */
async function callMethod(
  object: unknown,
  name: string,
  args: readonly unknown[],
): Promise<unknown> {
  if (typeof object !== "object" || object === null)
    throw new TypeError(`gerak: no ${name} to call`);
  const method: unknown = Reflect.get(object, name);
  if (typeof method !== "function") throw new TypeError(`gerak: Vite has no ${name}`);
  const result: unknown = await Reflect.apply(method, object, args);
  return result;
}

function firstLocalUrl(server: unknown): string | undefined {
  if (typeof server !== "object" || server === null) return undefined;
  const urls: unknown = Reflect.get(server, "resolvedUrls");
  if (typeof urls !== "object" || urls === null) return undefined;
  const local: unknown = Reflect.get(urls, "local");
  if (!Array.isArray(local)) return undefined;
  const first: unknown = local[0];
  return typeof first === "string" ? first : undefined;
}

async function viteOf(root: string): Promise<Served | undefined> {
  let entry: string;
  try {
    entry = createRequire(join(resolve(root), "package.json")).resolve("vite");
  } catch {
    return undefined;
  }
  const loaded: unknown = await import(pathToFileURL(entry).href);
  const server = await callMethod(loaded, "createServer", [
    { root, logLevel: "silent", server: { port: 0 } },
  ]);
  await callMethod(server, "listen", []);
  const close = async (): Promise<void> => {
    await callMethod(server, "close", []);
  };
  const url = firstLocalUrl(server);
  if (url === undefined) {
    await close();
    return undefined;
  }
  return { url, close };
}
