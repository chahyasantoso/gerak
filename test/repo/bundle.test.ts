import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const BUNDLE = join(ROOT, "dist", "gerak.browser.js");

function externalSpecifiers(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      found.push(node.moduleSpecifier.text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)
      found.push("<dynamic import>");
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("E31: dist/gerak.browser.js", () => {
  it("has no import or export-from statements", () => {
    expect(externalSpecifiers(BUNDLE)).toEqual([]);
  });

  it("exports every name exported by gerak, gerak/moves, gerak/dom and gerak/rig", async () => {
    const [core, moves, dom, rig, bundle] = await Promise.all([
      import(pathToFileURL(join(ROOT, "dist", "core", "index.js")).href),
      import(pathToFileURL(join(ROOT, "dist", "moves", "index.js")).href),
      import(pathToFileURL(join(ROOT, "dist", "dom", "index.js")).href),
      import(pathToFileURL(join(ROOT, "dist", "rig", "index.js")).href),
      import(pathToFileURL(BUNDLE).href),
    ]);

    const expected = [
      ...new Set([
        ...Object.keys(core),
        ...Object.keys(moves),
        ...Object.keys(dom),
        ...Object.keys(rig),
      ]),
    ].sort();
    const actual = Object.keys(bundle).sort();

    expect(actual).toEqual(expected);
  });
});
