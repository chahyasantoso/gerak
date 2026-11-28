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
    const path = decodeURIComponent(new URL(request.url ?? "/", "http://local").pathname);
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
    createReadStream(file).pipe(response);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address: AddressInfo | string | null = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
}

interface ViteServer {
  listen(): Promise<unknown>;
  close(): Promise<void>;
  readonly resolvedUrls: { readonly local: readonly string[] } | null;
}

function isViteModule(value: unknown): value is {
  createServer(options: object): Promise<ViteServer>;
} {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "createServer") === "function"
  );
}

async function viteOf(root: string): Promise<Served | undefined> {
  let entry: string;
  try {
    entry = createRequire(join(resolve(root), "package.json")).resolve("vite");
  } catch {
    return undefined;
  }
  const loaded: unknown = await import(pathToFileURL(entry).href);
  if (!isViteModule(loaded)) return undefined;
  const server = await loaded.createServer({ root, logLevel: "silent", server: { port: 0 } });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (url === undefined) {
    await server.close();
    return undefined;
  }
  return { url, close: () => server.close() };
}
