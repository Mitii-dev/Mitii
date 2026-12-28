import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import type ts from 'typescript';

import {
  COMMONJS_WRAPPER_NAMES,
  MISSING_EXPORT_CODES,
  UNRESOLVED_MODULE_CODES,
  UNRESOLVED_NAME_CODES,
} from './rules.js';

type TsApi = typeof ts;

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const NODE_MODULES_SEGMENT = /[\\/]node_modules[\\/]/;

/**
 * True when a `checkJs` diagnostic is a binding error that fails at runtime:
 * - a name with no declaration, import, or runtime global;
 * - a relative import whose target file does not exist;
 * - an import of a member a workspace ES module does not export.
 */
export function isRuntimeBindingError(params: {
  ts: TsApi;
  program: ts.Program;
  diagnostic: ts.Diagnostic;
  runtimeGlobals: ReadonlySet<string>;
}): boolean {
  const { diagnostic } = params;
  const file = diagnostic.file;
  if (!file || diagnostic.start === undefined) return false;
  const span = file.text.slice(
    diagnostic.start,
    diagnostic.start + (diagnostic.length ?? 0),
  );

  if (UNRESOLVED_NAME_CODES.has(diagnostic.code)) {
    return (
      IDENTIFIER.test(span) &&
      !COMMONJS_WRAPPER_NAMES.has(span) &&
      !params.runtimeGlobals.has(span)
    );
  }

  if (UNRESOLVED_MODULE_CODES.has(diagnostic.code)) {
    const specifier = unquote(span);
    return (
      specifier !== undefined &&
      isRelativeSpecifier(specifier) &&
      !existsSync(resolve(dirname(file.fileName), specifier))
    );
  }

  if (MISSING_EXPORT_CODES.has(diagnostic.code)) {
    const target = relativeImportTarget(
      params.ts,
      params.program,
      file,
      diagnostic.start,
    );
    return target !== undefined && isWorkspaceEsModule(params.ts, target);
  }

  return false;
}

function unquote(text: string): string | undefined {
  const quote = text[0];
  if ((quote === '"' || quote === "'") && text.endsWith(quote) && text.length >= 2) {
    return text.slice(1, -1);
  }
  return undefined;
}

function isRelativeSpecifier(specifier: string): boolean {
  return specifier.startsWith('./') || specifier.startsWith('../');
}

/** Source file named by the relative import/export statement at `position`. */
function relativeImportTarget(
  api: TsApi,
  program: ts.Program,
  file: ts.SourceFile,
  position: number,
): ts.SourceFile | undefined {
  const statement = file.statements.find(
    (node) => node.pos <= position && position < node.end,
  );
  if (
    !statement ||
    !(api.isImportDeclaration(statement) || api.isExportDeclaration(statement)) ||
    !statement.moduleSpecifier ||
    !api.isStringLiteral(statement.moduleSpecifier) ||
    !isRelativeSpecifier(statement.moduleSpecifier.text)
  ) {
    return undefined;
  }
  const symbol = program
    .getTypeChecker()
    .getSymbolAtLocation(statement.moduleSpecifier);
  const declaration = symbol?.valueDeclaration;
  return declaration && api.isSourceFile(declaration) ? declaration : undefined;
}

/**
 * ES modules have a static export list, so a missing member fails at link
 * time. CommonJS exports can be assigned dynamically and are never judged.
 * TypeScript treats every `.cjs`/`.mjs` file as a module, so module syntax is
 * read from the statements themselves.
 */
function isWorkspaceEsModule(api: TsApi, target: ts.SourceFile): boolean {
  return (
    !target.isDeclarationFile &&
    !NODE_MODULES_SEGMENT.test(target.fileName) &&
    target.statements.some((statement) => isModuleSyntax(api, statement))
  );
}

function isModuleSyntax(api: TsApi, statement: ts.Statement): boolean {
  if (
    api.isImportDeclaration(statement) ||
    api.isExportDeclaration(statement) ||
    api.isExportAssignment(statement)
  ) {
    return true;
  }
  return (
    api.canHaveModifiers(statement) &&
    (api.getModifiers(statement) ?? []).some(
      (modifier) => modifier.kind === api.SyntaxKind.ExportKeyword,
    )
  );
}
