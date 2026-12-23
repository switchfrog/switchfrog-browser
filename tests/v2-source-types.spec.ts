// ABOUTME: Validates the v2 source facade and consumer types without building distribution artifacts.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const program = ts.createProgram([join(packageRoot, "tests/v2-types.ts")], {
  target: ts.ScriptTarget.ES2024,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  verbatimModuleSyntax: true,
  types: [],
});

describe("v2 source public contract", () => {
  it("compiles the focused public consumer with every removed API rejected", () => {
    const diagnostics = ts.getPreEmitDiagnostics(program).map((diagnostic) => {
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
      if (!diagnostic.file || diagnostic.start === undefined) return message;
      const position = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
      return `${diagnostic.file.fileName}:${position.line + 1}:${position.character + 1} ${message}`;
    });
    expect(diagnostics).toEqual([]);
  }, 60_000);

  it("exports the loader and its typed error at runtime and the required public types", () => {
    const source = program.getSourceFile(join(packageRoot, "src/v2-loader.ts"))!;
    const checker = program.getTypeChecker();
    const module = checker.getSymbolAtLocation(source)!;
    const exports = checker.getExportsOfModule(module);
    const runtime = exports.filter((symbol) => {
      const target =
        symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
      return Boolean(target.flags & ts.SymbolFlags.Value);
    });
    expect(runtime.map((symbol) => symbol.getName()).sort()).toEqual([
      "SwitchfrogLoadError",
      "loadSwitchfrog",
    ]);
    expect(exports.map((symbol) => symbol.getName()).sort()).toEqual([
      "Assessment",
      "AssessmentScore",
      "BrowserIdentity",
      "FlushOptions",
      "Switchfrog",
      "SwitchfrogEvents",
      "SwitchfrogLoadError",
      "SwitchfrogLoadErrorCode",
      "SwitchfrogLoadOptions",
      "SwitchfrogOptions",
      "SwitchfrogSession",
      "SwitchfrogStatus",
      "TokenOptions",
      "loadSwitchfrog",
    ]);
  });
});
