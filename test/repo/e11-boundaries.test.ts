import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FOLDERS = ["core", "moves"] as const;
const ALLOWED = FOLDERS.map((folder) => join(ROOT, "src", folder));

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/.test(entry.name) ? [path] : [];
  });
}

/** Every module a file names: imports, exports, `import()` calls and `import("…")` types. */
function specifiers(file: string): string[] {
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
    else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    )
      found.push(node.moduleReference.expression.getText(source));
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const first = node.arguments[0];
      found.push(first !== undefined && ts.isStringLiteral(first) ? first.text : "<computed>");
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    )
      found.push(node.argument.literal.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const reference of [...source.libReferenceDirectives, ...source.typeReferenceDirectives])
    found.push(`<reference ${reference.fileName}>`);
  return found;
}

function inside(path: string, folder: string): boolean {
  const rest = relative(folder, path);
  return rest !== "" && !rest.startsWith("..") && !rest.startsWith(sep);
}

describe("E11: core and moves know no browser and no tooling", () => {
  for (const folder of FOLDERS) {
    it(`${folder} compiles on its own tsconfig, with no DOM lib and no ambient types`, () => {
      const configPath = join(ROOT, "src", folder, "tsconfig.json");
      const read = ts.readConfigFile(configPath, ts.sys.readFile);
      const config = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(configPath));
      const libs = config.options.lib ?? [];

      expect(libs.length).toBeGreaterThan(0);
      expect(libs.filter((lib) => !/^lib\.es[\w.]*\.d\.ts$/i.test(lib))).toEqual([]);
      expect(config.options.types).toEqual([]);
      const compiled = new Set(config.fileNames.map((name) => resolve(name)));
      const uncompiled = sources(join(ROOT, "src", folder)).filter(
        (file) => !compiled.has(resolve(file)),
      );
      expect(uncompiled.map((file) => relative(ROOT, file))).toEqual([]);

      const program = ts.createProgram(config.fileNames, config.options);
      const problems = ts
        .getPreEmitDiagnostics(program)
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
      expect(problems).toEqual([]);
    });

    it(`${folder} imports only from core and moves, by relative path`, () => {
      const outside: string[] = [];
      for (const file of sources(join(ROOT, "src", folder))) {
        for (const specifier of specifiers(file)) {
          const local = specifier.startsWith("./") || specifier.startsWith("../");
          const target = resolve(dirname(file), specifier);
          if (!local || !ALLOWED.some((allowed) => inside(target, allowed)))
            outside.push(`${relative(ROOT, file)} -> ${specifier}`);
        }
      }
      expect(outside).toEqual([]);
    });
  }
});

describe("three is imported by nothing but itself", () => {
  const THREE = join(ROOT, "src", "three");
  const local = (specifier: string): boolean =>
    specifier.startsWith("./") || specifier.startsWith("../");

  it("src/three imports only three, core and moves", () => {
    const outside: string[] = [];
    for (const file of sources(THREE)) {
      for (const specifier of specifiers(file)) {
        const target = resolve(dirname(file), specifier);
        const allowed = local(specifier)
          ? [THREE, ...ALLOWED].some((folder) => inside(target, folder))
          : specifier === "three";
        if (!allowed) outside.push(`${relative(ROOT, file)} -> ${specifier}`);
      }
    }
    expect(outside).toEqual([]);
  });

  it("no other src folder and not src/browser.ts imports src/three", () => {
    const importers: string[] = [];
    const files = [
      ...sources(join(ROOT, "src")).filter((file) => !inside(file, THREE)),
      join(ROOT, "src", "browser.ts"),
    ];
    for (const file of files) {
      for (const specifier of specifiers(file)) {
        if (!local(specifier)) continue;
        const target = resolve(dirname(file), specifier);
        if (target === THREE || inside(target, THREE))
          importers.push(`${relative(ROOT, file)} -> ${specifier}`);
      }
    }
    expect(importers).toEqual([]);
  });

  it("dist/gerak.browser.js contains no three import", () => {
    const bundle = readFileSync(join(ROOT, "dist", "gerak.browser.js"), "utf8");
    expect(bundle).not.toMatch(/(?:from|import)\s*\(?\s*["']three["']/);
  });
});
