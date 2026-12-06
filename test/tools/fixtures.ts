import { fileURLToPath } from "node:url";
import { parseScript, type RenderReport } from "../../src/tools/index.ts";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const SCRIPT = parseScript(
  JSON.stringify({
    track: "[data-box]",
    name: "data-box",
    bursts: [
      [
        ["#add", 0],
        ["#add", 80],
        ["#add", 80],
      ],
      [
        ["#shift", 0],
        ["#add", 60],
      ],
    ],
    settle: 900,
  }),
);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseRenderReport(raw: string): RenderReport {
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data)) throw new TypeError("render report must be an object");
  if (
    typeof data.clean !== "boolean" ||
    typeof data.frames !== "number" ||
    typeof data.verified !== "boolean" ||
    typeof data.same !== "boolean" ||
    !Array.isArray(data.pageErrors) ||
    !Array.isArray(data.differences)
  )
    throw new TypeError("render report missing fields");
  const pageErrors = data.pageErrors.map((e) => {
    if (typeof e !== "string") throw new TypeError("pageError must be string");
    return e;
  });
  const differences = data.differences.map((d) => {
    if (typeof d !== "string") throw new TypeError("difference must be string");
    return d;
  });
  const base: { -readonly [K in keyof RenderReport]: RenderReport[K] } = {
    clean: data.clean,
    frames: data.frames,
    pageErrors,
    verified: data.verified,
    same: data.same,
    differences,
  };
  if (data.looped !== undefined) {
    if (typeof data.looped !== "boolean") throw new TypeError("looped must be boolean");
    base.looped = data.looped;
  }
  if (data.seam !== undefined) {
    if (data.seam !== "poses" && data.seam !== "bytes")
      throw new TypeError('seam must be "poses" or "bytes"');
    base.seam = data.seam;
  }
  if (data.sheet !== undefined) {
    if (typeof data.sheet !== "string") throw new TypeError("sheet must be string");
    base.sheet = data.sheet;
  }
  return base;
}
