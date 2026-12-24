import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const entry = `${root}src/moves/index.ts`;
const target = `${root}docs/engine.md`;
const START = "<!-- moves: written from the source by npm run reference -->";
const END = "<!-- end of moves -->";

const MOVES = [
  "springTo",
  "easeTo",
  "arc",
  "kick",
  "shift",
  "throwOut",
  "glide",
  "snapTo",
  "carry",
  "follow",
  "oscillate",
  "keyframes",
  "along",
];
const FUNCTIONS = [
  "loop",
  "scrub",
  "stepped",
  "path",
  "stagger",
  "backEase",
  "cubicBezier",
  "springEase",
  "springFeel",
  "landing",
  "rubberBand",
  "unband",
  "seeded",
  "mix",
  "clamp",
  "wrap",
  "spring",
  "springMemory",
  "project3d",
  "unproject3d",
  "viewSize3d",
];

/** The moves section of `engine.md`, written from `gerak/moves`' types and doc comments. */
export function movesSection() {
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2023,
    strict: true,
    exactOptionalPropertyTypes: true,
    allowImportingTsExtensions: true,
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  const module = checker.getSymbolAtLocation(program.getSourceFile(entry));
  const exports = new Map(
    checker.getExportsOfModule(module).map((symbol) => {
      const real = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
      return [symbol.getName(), real];
    }),
  );
  const get = (name) => {
    const symbol = exports.get(name);
    if (symbol === undefined) throw new Error(`reference: gerak/moves has no export ${name}`);
    return symbol;
  };
  const doc = (symbol) =>
    ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim().replace(/\s+/g, " ");
  const typeOf = (symbol) =>
    checker.getTypeOfSymbolAtLocation(symbol, symbol.valueDeclaration ?? symbol.declarations?.[0]);

  const lines = [START, ""];
  const said = new Set();
  for (const name of MOVES) {
    const shape = get(`${name[0].toUpperCase()}${name.slice(1)}Params`);
    const members = checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(shape));
    const keys = members.map(
      (m) => `${m.getName()}${m.flags & ts.SymbolFlags.Optional ? "?" : ""}`,
    );
    const notes = members
      .map((m) => (doc(m) ? `\`${m.getName()}\`: ${doc(m)}` : ""))
      .filter((note) => note !== "" && !said.has(note));
    for (const note of notes) said.add(note);
    lines.push(
      `- **\`${name}\`** \`{ ${keys.join(", ")} }\`. ${doc(get(name))} ${notes.join(" ")}`.trim(),
    );
  }
  lines.push("", `Spring moves: ${doc(get("SpringParams"))}`, "");
  const curves = checker.getPropertiesOfType(typeOf(get("ease"))).map((p) => p.getName());
  lines.push(
    `- \`ease\`: Curves, each \`(u) => number\`: ${curves.map((c) => `\`${c}\``).join(", ")}.`,
  );
  for (const name of FUNCTIONS) {
    const symbol = get(name);
    const [signature] = checker.getSignaturesOfType(typeOf(symbol), ts.SignatureKind.Call);
    const args =
      signature === undefined ? "" : signature.parameters.map((p) => p.getName()).join(", ");
    lines.push(`- \`${name}(${args})\`: ${doc(symbol)}`);
  }
  lines.push(`- \`EULER_ORDER_3D\`: \`"ZXY"\`. ${doc(get("EULER_ORDER_3D"))}`);
  lines.push("", END);
  return lines.join("\n");
}

/** `engine.md` with its moves section rewritten. */
export function withMoves(page) {
  const start = page.indexOf(START);
  const end = page.indexOf(END);
  if (start < 0 || end < start) throw new Error("reference: engine.md has no moves markers");
  return `${page.slice(0, start)}${movesSection()}${page.slice(end + END.length)}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const current = readFileSync(target, "utf8");
  const next = withMoves(current);
  if (process.argv.includes("--check")) {
    if (current !== next) {
      console.error("docs/engine.md's moves section is out of date; run npm run reference");
      process.exitCode = 1;
    }
  } else writeFileSync(target, next);
}
