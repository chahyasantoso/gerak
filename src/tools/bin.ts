#!/usr/bin/env node
import { checkPage, readScript, renderPage, replayPage } from "./commands.ts";

const COMMANDS = ["render", "replay", "check"] as const;
type Command = (typeof COMMANDS)[number];

const USAGE = `usage: gerak <render | replay | check>
  gerak check <folder> <page> <script.json>    play the clicks slow and overlapping; report jumps
  gerak replay <folder> <page> <script.json>   play the clicks on virtual time at 60 and 30 fps; compare
  gerak render <folder> <page> --ms <n> [--fps 30] [--out frames] [--size 1280x720] [--verify] [--loop] [--sheet sheet.png]`;

const BOOLEAN_FLAGS: ReadonlySet<string> = new Set(["--verify", "--loop"]);

function isCommand(word: string | undefined): word is Command {
  return COMMANDS.some((command) => command === word);
}

function flag(args: readonly string[], name: string): string | undefined {
  const at = args.indexOf(`--${name}`);
  if (at < 0) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith("--"))
    throw new RangeError(`gerak: --${name} requires a value`);
  return value;
}

function hasFlag(args: readonly string[], name: string): boolean {
  return args.includes(`--${name}`);
}

function numberFlag(args: readonly string[], name: string, otherwise: number): number {
  const given = flag(args, name);
  if (given === undefined) return otherwise;
  const value = Number(given);
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`gerak: --${name} must be a number above 0`);
  return value;
}

/** The words that are not flags or a flag's value. */
function positionals(args: readonly string[]): string[] {
  const words: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i];
    if (word === undefined) continue;
    if (BOOLEAN_FLAGS.has(word)) continue;
    if (word.startsWith("--")) i += 1;
    else words.push(word);
  }
  return words;
}

function size(args: readonly string[]): readonly [number, number] {
  const given = flag(args, "size") ?? "1280x720";
  const match = /^(\d+)x(\d+)$/.exec(given);
  const width = Number(match?.[1]);
  const height = Number(match?.[2]);
  if (!(width > 0 && height > 0))
    throw new RangeError("gerak: --size is WIDTHxHEIGHT, as 1280x720");
  return [width, height];
}

async function main(args: readonly string[]): Promise<number> {
  const [word, folder, page, scriptFile] = positionals(args);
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
      const [width, height] = size(args);
      const sheet = flag(args, "sheet");
      const options: Parameters<typeof renderPage>[2] = {
        ms: numberFlag(args, "ms", 1000),
        fps: numberFlag(args, "fps", 30),
        out: flag(args, "out") ?? "frames",
        width,
        height,
        verify: hasFlag(args, "verify"),
        loop: hasFlag(args, "loop"),
      };
      const report = await renderPage(
        folder,
        page,
        sheet === undefined ? options : { ...options, sheet },
      );
      console.log(JSON.stringify(report, null, 2));
      return report.clean ? 0 : 1;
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
