#!/usr/bin/env node
import { checkPage, readScript, renderPage, replayPage } from "./commands.ts";

const COMMANDS = ["render", "replay", "check"] as const;
type Command = (typeof COMMANDS)[number];

const USAGE = `usage: gerak <render | replay | check>
  gerak check <folder> <page> <script.json>    play the clicks slow and overlapping; report jumps
  gerak replay <folder> <page> <script.json>   play the clicks on virtual time at 60 and 30 fps; compare
  gerak render <folder> <page> --ms <n> [--fps 30] [--out frames] [--size 1280x720]`;

function isCommand(word: string | undefined): word is Command {
  return COMMANDS.some((command) => command === word);
}

function flag(args: readonly string[], name: string): string | undefined {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : args[at + 1];
}

function numberFlag(args: readonly string[], name: string, otherwise: number): number {
  const given = flag(args, name);
  if (given === undefined) return otherwise;
  const value = Number(given);
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`gerak: --${name} must be a number above 0`);
  return value;
}

async function main(args: readonly string[]): Promise<number> {
  const [word, folder, page, scriptFile] = args;
  if (!isCommand(word) || folder === undefined || page === undefined) {
    console.error(USAGE);
    return 2;
  }
  switch (word) {
    case "check": {
      if (scriptFile === undefined) break;
      const report = await checkPage(folder, page, await readScript(scriptFile));
      console.log(JSON.stringify(report, null, 2));
      return report.clean ? 0 : 1;
    }
    case "replay": {
      if (scriptFile === undefined) break;
      const report = await replayPage(folder, page, await readScript(scriptFile));
      console.log(JSON.stringify(report, null, 2));
      return report.same ? 0 : 1;
    }
    case "render": {
      const [width, height] = (flag(args, "size") ?? "1280x720").split("x").map(Number);
      const count = await renderPage(folder, page, {
        ms: numberFlag(args, "ms", 1000),
        fps: numberFlag(args, "fps", 30),
        out: flag(args, "out") ?? "frames",
        width: width ?? 1280,
        height: height ?? 720,
      });
      console.log(`rendered ${count} frames`);
      return 0;
    }
  }
  console.error(USAGE);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);
