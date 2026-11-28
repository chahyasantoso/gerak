#!/usr/bin/env node
const COMMANDS = ["render", "replay", "check"] as const;
type Command = (typeof COMMANDS)[number];

function isCommand(word: string | undefined): word is Command {
  return COMMANDS.some((command) => command === word);
}

function main(args: readonly string[]): number {
  const word = args[0];
  if (!isCommand(word)) {
    console.error(`usage: gerak <${COMMANDS.join(" | ")}>`);
    return 2;
  }
  switch (word) {
    case "render":
    case "replay":
    case "check":
      console.error(`gerak: ${word} is not built`);
      return 1;
  }
}

process.exitCode = main(process.argv.slice(2));
