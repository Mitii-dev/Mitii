import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import bundledTs from 'typescript';
import type { DiagnosticItem } from '@mitii/v8';

import { scriptVersion, toRelative } from '../typescriptLanguageServiceSupport.js';
import { isRuntimeBindingError } from './isRuntimeBindingError.js';
import {
  JAVASCRIPT_FAMILY_FILE,
  JSX_FILE,
  RUNNER_GLOBAL_TYPE_ENTRIES,
} from './rules.js';

type TsApi = typeof bundledTs;

export interface JavaScriptBindingChecker {
  /** Binding errors (and JSX syntax errors) for JavaScript-family paths. */
  check(relativePaths: readonly string[]): DiagnosticItem[];
  dispose(): void;
}

/**
 * Finds JavaScript code that fails at runtime because a binding is missing:
 * an undeclared name, a relative import of a file that does not exist, or a
 * named import a workspace ES module does not export.
 *
 * Builds an in-memory `checkJs` TypeScript program over the requested files
 * with Mitii's bundled compiler and keeps only the binding findings listed in
 * `rules.ts`; type opinions never surface. Never executes workspace code.
 * Plain JS syntax errors stay with Node's parser; JSX syntax errors come from
 * here because Node cannot parse JSX.
 */
export function createJavaScriptBindingChecker(options: {
  workspaceRoot: string;
  /** Names a JS runtime defines globally. Defaults to the host's `globalThis`. */
  runtimeGlobals?: ReadonlySet<string>;
}): JavaScriptBindingChecker {
  const ts: TsApi = bundledTs;
  const root = resolve(options.workspaceRoot);
  const runtimeGlobals =
    options.runtimeGlobals ?? new Set(Object.getOwnPropertyNames(globalThis));
  const rootFiles = new Set<string>();
  let compilerOptions = buildCompilerOptions(ts, root);
  let globalDeclarations = runnerGlobalDeclarations(ts, root, compilerOptions);

  const host: bundledTs.LanguageServiceHost = {
    getCompilationSettings: () => compilerOptions,
    getScriptFileNames: () =>
      [...globalDeclarations, ...rootFiles].filter((file) => ts.sys.fileExists(file)),
    getScriptVersion: (fileName) => scriptVersion(fileName),
    getScriptSnapshot: (fileName) => {
      const text = ts.sys.readFile(fileName);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => root,
    getDefaultLibFileName: (settings) => ts.getDefaultLibFilePath(settings),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  };
  const service = ts.createLanguageService(host, ts.createDocumentRegistry());

  return {
    check(relativePaths) {
      const files = relativePaths
        .filter((path) => JAVASCRIPT_FAMILY_FILE.test(path))
        .map((path) => resolve(root, path))
        .filter((file) => toRelative(root, file) && ts.sys.fileExists(file));
      if (files.length === 0) return [];
      for (const file of files) rootFiles.add(file);
      // Dependencies can be installed mid-run; pick up new global declarations.
      const next = buildCompilerOptions(ts, root);
      if (JSON.stringify(next.types) !== JSON.stringify(compilerOptions.types)) {
        compilerOptions = next;
      }
      globalDeclarations = runnerGlobalDeclarations(ts, root, compilerOptions);

      const items: DiagnosticItem[] = [];
      for (const file of files) {
        try {
          items.push(...checkFile(file));
        } catch {
          // A compiler failure on one file must not hide findings on others.
        }
      }
      return items;
    },
    dispose() {
      service.dispose();
    },
  };

  function checkFile(file: string): DiagnosticItem[] {
    const syntactic = service.getSyntacticDiagnostics(file);
    if (syntactic.length > 0) {
      // Semantic results on a file that does not parse are noise.
      return JSX_FILE.test(file) ? mapAll(syntactic) : [];
    }
    const semantic = service.getSemanticDiagnostics(file);
    const program = service.getProgram();
    if (!program) return [];
    return mapAll(
      semantic.filter((diagnostic) =>
        isRuntimeBindingError({ ts, program, diagnostic, runtimeGlobals }),
      ),
    );
  }

  function mapAll(diagnostics: readonly bundledTs.Diagnostic[]): DiagnosticItem[] {
    const items: DiagnosticItem[] = [];
    for (const diagnostic of diagnostics) {
      const item = toDiagnosticItem(ts, root, diagnostic);
      if (item) items.push(item);
    }
    return items;
  }
}

function buildCompilerOptions(ts: TsApi, root: string): bundledTs.CompilerOptions {
  const typeRoot = join(root, 'node_modules', '@types');
  const base: bundledTs.CompilerOptions = {
    allowJs: true,
    checkJs: true,
    noEmit: true,
    jsx: ts.JsxEmit.Preserve,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ESNext,
    lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    allowImportingTsExtensions: true,
    allowSyntheticDefaultImports: true,
    esModuleInterop: true,
    resolveJsonModule: true,
    skipLibCheck: true,
    maxNodeModuleJsDepth: 0,
    typeRoots: [typeRoot],
  };
  return { ...base, types: installedTypePackages(typeRoot) };
}

/** Every installed `@types/*` package, so their globals are known. */
function installedTypePackages(typeRoot: string): string[] {
  const names: string[] = [];
  try {
    for (const entry of readdirSync(typeRoot, { withFileTypes: true })) {
      if (!entry.name.startsWith('.') && (entry.isDirectory() || entry.isSymbolicLink())) {
        names.push(entry.name);
      }
    }
  } catch {
    // No @types folder.
  }
  return names.sort();
}

/** Declaration files of installed runner global entry points. */
function runnerGlobalDeclarations(
  ts: TsApi,
  root: string,
  options: bundledTs.CompilerOptions,
): string[] {
  const containingFile = join(root, '__mitii_bindings__.ts');
  const files: string[] = [];
  for (const entry of RUNNER_GLOBAL_TYPE_ENTRIES) {
    const resolved = ts.resolveTypeReferenceDirective(
      entry,
      containingFile,
      { ...options, types: [] },
      ts.sys,
    ).resolvedTypeReferenceDirective;
    if (resolved?.resolvedFileName) files.push(resolved.resolvedFileName);
  }
  return files;
}

function toDiagnosticItem(
  ts: TsApi,
  root: string,
  diagnostic: bundledTs.Diagnostic,
): DiagnosticItem | undefined {
  if (!diagnostic.file || diagnostic.start === undefined) return undefined;
  const path = toRelative(root, diagnostic.file.fileName);
  if (!path) return undefined;
  const start = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
  const end = diagnostic.file.getLineAndCharacterOfPosition(
    diagnostic.start + (diagnostic.length ?? 0),
  );
  return {
    path,
    severity: 'error',
    message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
    startLine: start.line + 1,
    startColumn: start.character + 1,
    endLine: end.line + 1,
    endColumn: end.character + 1,
    source: 'typescript',
    code: `TS${diagnostic.code}`,
  };
}
