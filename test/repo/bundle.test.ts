import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const BUNDLE = join(ROOT, "dist", "gerak.browser.js");
const SMALL = join(ROOT, "dist", "gerak.browser.min.js");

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

  it("comes minified too, with the same exports", async () => {
    const [full, small] = await Promise.all([
      import(pathToFileURL(BUNDLE).href),
      import(pathToFileURL(SMALL).href),
    ]);
    expect(Object.keys(small).sort()).toEqual(Object.keys(full).sort());
    expect(statSync(SMALL).size).toBeLessThan(statSync(BUNDLE).size / 1.8);
  });
});

describe("a page with a bundler", () => {
  it("leaves out the modules it does not use, and keeps what a move says of itself", () => {
    const { outputFiles } = buildSync({
      stdin: {
        contents: `import { createEngine } from "gerak"; import { follow } from "gerak/moves"; console.log(createEngine, follow);`,
        resolveDir: ROOT,
      },
      bundle: true,
      format: "esm",
      write: false,
    });
    const text = outputFiles[0]?.text ?? "";
    expect(text).toContain("restsAfter(follow");
    expect(text).not.toContain("function rubberBand");
    expect(text).not.toContain("function keyframes");
    expect(text).not.toContain("var keyframes");
  });
});

describe("E135: a first load that places a picture for 3D", () => {
  it("has no Three.js in it", () => {
    const { metafile } = buildSync({
      stdin: {
        contents: `import { createWriterRouter } from "gerak/dom"; import { project3d, unproject3d, viewSize3d } from "gerak/moves"; console.log(createWriterRouter, project3d, unproject3d, viewSize3d);`,
        resolveDir: ROOT,
      },
      bundle: true,
      format: "esm",
      metafile: true,
      write: false,
    });
    const inputs = Object.keys(metafile.inputs);
    expect(inputs.some((path) => path.includes("space3d"))).toBe(true);
    expect(inputs.filter((path) => path.includes("three"))).toEqual([]);
  });
});
