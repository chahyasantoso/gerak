#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  type CheckOptions,
  checkPage,
  checkPageSizes,
  readScript,
  renderPage,
  replayPage,
  replayPageSizes,
} from "./commands.ts";
import { closestNames, docEntries, docEntriesFor, docSections } from "./docs.ts";
import { checkMotion } from "./motion.ts";
import { parseMotionScript } from "./motion-script.ts";
import type { Viewport } from "./page.ts";
import { checkSkills, installSkills } from "./skills.ts";

const MOTION_MODULE = /\.(?:m?js|ts)$/;

const COMMANDS = ["render", "replay", "check", "docs", "skills"] as const;
type Command = (typeof COMMANDS)[number];

const USAGE = `usage: gerak <render | replay | check | docs | skills>
  gerak check <motion.js|.mjs|.ts> <script.json>   play the motion module on numbers; report jumps, settle and frame rate
  gerak check <folder> <page> <script.json> [--sizes WxH,WxH] [--sheet sheet.png] [--real] [--diagnostics] [--reduced]
      play on virtual time, overlapping and (when a step waits) slow; report jumps
      --real adds a real-time session reported as info; --diagnostics adds frame counts,
      and with --real the startup metrics (boot), what the first input sets off (firstInput) and real frame time per span of the scroll (tenths, or the script's spans)
      --reduced opens it for a visitor who asked for reduced motion and names what still moves by itself
  gerak replay <folder> <page> <script.json> [--sizes WxH,WxH]   play on virtual time at 60 and 30 fps; compare
  gerak render <folder> <page> --ms <n> [--fps 30] [--out frames] [--size 1280x720] [--verify] [--loop] [--sheet sheet.png] [--stall ms]
  gerak docs [name]    print the engine.md entry or section called name, or list the entries
  gerak skills [--dir <path>] [--check]   install the agent skills into .claude/skills; --check lists each
      installed file that differs, is missing or is extra, and exits 1 when there is any`;

const ENGINE_DOC = new URL("../../docs/engine.md", import.meta.url);

const BOOLEAN_FLAGS: ReadonlySet<string> = new Set([
  "--verify",
  "--loop",
  "--real",
  "--diagnostics",
  "--reduced",
  "--check",
]);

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

function parseSize(given: string, flagName: string): Viewport {
  const match = /^(\d+)x(\d+)$/.exec(given);
  const width = Number(match?.[1]);
  const height = Number(match?.[2]);
  if (!(width > 0 && height > 0))
    throw new RangeError(`gerak: --${flagName} is WIDTHxHEIGHT, as 1280x720`);
  return { width, height };
}

function size(args: readonly string[]): readonly [number, number] {
  const { width, height } = parseSize(flag(args, "size") ?? "1280x720", "size");
  return [width, height];
}

function sizesFlag(args: readonly string[]): Viewport[] | undefined {
  const given = flag(args, "sizes");
  if (given === undefined) return undefined;
  const parts = given.split(",").map((part) => part.trim());
  if (parts.length === 0 || parts.some((part) => part === ""))
    throw new RangeError("gerak: --sizes is WIDTHxHEIGHT,WIDTHxHEIGHT");
  return parts.map((part) => parseSize(part, "sizes"));
}

async function main(args: readonly string[]): Promise<number> {
  const [word, folder, page, scriptFile] = positionals(args);
  if (!isCommand(word)) {
    console.error(USAGE);
    return 2;
  }
  switch (word) {
    case "docs": {
      if (page !== undefined) break;
      const markdown = await readFile(ENGINE_DOC, "utf8");
      if (folder === undefined) {
        for (const entry of docEntries(markdown)) console.log(entry.name);
        return 0;
      }
      const found = docEntriesFor(markdown, folder);
      if (found.length > 0) {
        console.log(found.map((entry) => entry.text).join("\n\n"));
        return 0;
      }
      const sections = docSections(markdown);
      const section = sections.find(({ name }) => name.toLowerCase() === folder.toLowerCase());
      if (section !== undefined) {
        console.log(section.text);
        return 0;
      }
      const names = [...docEntries(markdown), ...sections].map((item) => item.name);
      const closest = closestNames(names, folder);
      console.error(`gerak: no entry for ${folder}; closest: ${closest.join(", ")}`);
      return 1;
    }
    case "skills": {
      if (folder !== undefined) break;
      const dir = resolve(flag(args, "dir") ?? ".claude/skills");
      if (!hasFlag(args, "check")) {
        for (const path of await installSkills(dir)) console.log(`wrote ${path}`);
        return 0;
      }
      const differences = await checkSkills(dir);
      for (const difference of differences) console.log(`${difference.kind} ${difference.path}`);
      return differences.length === 0 ? 0 : 1;
    }
    case "check": {
      if (folder === undefined || page === undefined) break;
      if (scriptFile === undefined) {
        if (!MOTION_MODULE.test(folder)) break;
        const report = await checkMotion(folder, parseMotionScript(await readFile(page, "utf8")));
        console.log(JSON.stringify(report, null, 2));
        return report.clean ? 0 : 1;
      }
      const script = await readScript(scriptFile);
      const sizes = sizesFlag(args);
      const sheet = flag(args, "sheet");
      const options: CheckOptions = {
        ...(sheet === undefined ? {} : { sheet }),
        real: hasFlag(args, "real"),
        diagnostics: hasFlag(args, "diagnostics"),
        reduced: hasFlag(args, "reduced"),
      };
      if (sizes !== undefined) {
        const report = await checkPageSizes(folder, page, script, sizes, options);
        console.log(JSON.stringify(report, null, 2));
        return report.clean ? 0 : 1;
      }
      const report = await checkPage(folder, page, script, undefined, options);
      console.log(JSON.stringify(report, null, 2));
      return report.clean ? 0 : 1;
    }
    case "replay": {
      if (folder === undefined || page === undefined || scriptFile === undefined) break;
      const script = await readScript(scriptFile);
      const sizes = sizesFlag(args);
      if (sizes !== undefined) {
        const report = await replayPageSizes(folder, page, script, sizes);
        console.log(JSON.stringify(report, null, 2));
        return report.clean ? 0 : 1;
      }
      const report = await replayPage(folder, page, script);
      console.log(JSON.stringify(report, null, 2));
      return report.same ? 0 : 1;
    }
    case "render": {
      if (folder === undefined || page === undefined) break;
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
        ...(flag(args, "stall") === undefined ? {} : { stall: numberFlag(args, "stall", 0) }),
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
