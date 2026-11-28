import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const entry = `${root}src/moves/index.ts`;
const target = `${root}docs/moves.md`;

const GROUPS = [
  ["Moves", ["springTo", "easeTo", "arc", "kick", "throwOut"]],
  ["Curves", ["ease", "backEase", "springEase"]],
  ["Math", ["spring", "springMemory", "mix", "clamp", "seeded"]],
];

/** The reference page for `gerak/moves`, written from the exports' types and doc comments. */
export function reference() {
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
  const source = program.getSourceFile(entry);
  const module = checker.getSymbolAtLocation(source);
  const exports = new Map(
    checker.getExportsOfModule(module).map((symbol) => {
      const real = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
      return [symbol.getName(), real];
    }),
  );
  const doc = (symbol) => ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim();
  const flat = (text) => text.replace(/\s+/g, " ");
  const lines = [
    "# gerak/moves",
    "",
    "Every export of `gerak/moves`, generated from its source. [engine.md](engine.md) explains how moves run;",
    "each move here is `(t, start, params) => pose | null`, passed to `element.run(move, params)`.",
    "",
  ];
  const params = (name) => exports.get(`${name[0].toUpperCase()}${name.slice(1)}Params`);
  for (const [title, names] of GROUPS) {
    lines.push(`## ${title}`, "");
    for (const name of names) {
      const symbol = exports.get(name);
      if (symbol === undefined) throw new Error(`reference: gerak/moves has no export ${name}`);
      const declaration = symbol.valueDeclaration ?? symbol.declarations?.[0];
      const type = checker.getTypeOfSymbolAtLocation(symbol, declaration);
      lines.push(`### \`${name}\``, "", doc(symbol), "");
      const shape = title === "Moves" ? params(name) : undefined;
      if (shape !== undefined) {
        lines.push(`\`${name}(t, start, params)\`, with params:`, "");
        const declared = checker.getDeclaredTypeOfSymbol(shape);
        for (const member of checker.getPropertiesOfType(declared)) {
          const memberType = checker.getTypeOfSymbolAtLocation(member, declaration);
          const optional = member.flags & ts.SymbolFlags.Optional ? "?" : "";
          const note = doc(member);
          lines.push(
            `- \`${member.getName()}${optional}: ${flat(checker.typeToString(memberType))}\`${note ? ` — ${note}` : ""}`,
          );
        }
        if (shape.getName() === "SpringToParams" || shape.getName() === "KickParams") {
          const base = exports.get("SpringParams");
          if (base !== undefined && doc(base)) lines.push("", doc(base));
        }
      } else if (name === "ease") {
        lines.push(
          `Curves: ${checker
            .getPropertiesOfType(type)
            .map((p) => `\`${p.getName()}\``)
            .join(", ")}.`,
        );
      } else {
        lines.push("```ts", `${name}: ${flat(checker.typeToString(type))}`, "```");
      }
      lines.push("");
    }
  }
  lines.push("## Types", "");
  for (const name of ["Ease", "SpringOptions", "SpringState"]) {
    const symbol = exports.get(name);
    if (symbol === undefined) throw new Error(`reference: gerak/moves has no type ${name}`);
    const declared = checker.getDeclaredTypeOfSymbol(symbol);
    const members = checker.getPropertiesOfType(declared);
    const shape =
      members.length === 0
        ? flat(checker.typeToString(declared, undefined, ts.TypeFormatFlags.InTypeAlias))
        : `{ ${members
            .map((member) => {
              const declaration = member.valueDeclaration ?? member.declarations?.[0];
              return `${member.getName()}: ${flat(checker.typeToString(checker.getTypeOfSymbolAtLocation(member, declaration)))}`;
            })
            .join("; ")} }`;
    lines.push(
      `### \`${name}\``,
      "",
      doc(symbol),
      "",
      "```ts",
      `type ${name} = ${shape}`,
      "```",
      "",
    );
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = reference();
  if (process.argv.includes("--check")) {
    const current = readFileSync(target, "utf8");
    if (current !== text) {
      console.error("docs/moves.md is out of date; run npm run reference");
      process.exitCode = 1;
    }
  } else writeFileSync(target, text);
}
