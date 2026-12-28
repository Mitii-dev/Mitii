import type {
  DiagnosticItem,
  DiagnosticsPort,
  DiagnosticsSettleOptions,
} from '@mitii/v8';

import {
  createJavaScriptBindingChecker,
  type JavaScriptBindingChecker,
} from './createJavaScriptBindingChecker.js';
import { JAVASCRIPT_FAMILY_FILE } from './rules.js';

export type DisposableDiagnosticsPort = DiagnosticsPort & { dispose(): void };

/**
 * Adds JavaScript binding errors to a host's diagnostics. Language services
 * and editors report nothing for untyped JavaScript unless the project turns
 * on `checkJs`, so an undeclared name or a missing import would otherwise
 * read as "no problems". Findings the inner port already reports are not
 * repeated. Workspace-wide reads (no paths) stay with the inner port.
 */
export function withJavaScriptBindingDiagnostics(
  inner: DiagnosticsPort,
  options: { workspaceRoot: string; checker?: JavaScriptBindingChecker },
): DisposableDiagnosticsPort {
  const checker =
    options.checker ??
    createJavaScriptBindingChecker({ workspaceRoot: options.workspaceRoot });

  const port: DisposableDiagnosticsPort = {
    async readDiagnostics(params) {
      const base = await inner.readDiagnostics(params);
      if (!params.paths || params.paths.length === 0) return base;
      return mergeDiagnostics(base, checker.check(params.paths));
    },
    coversFile(relativePath) {
      if (JAVASCRIPT_FAMILY_FILE.test(relativePath)) return true;
      return inner.coversFile ? inner.coversFile(relativePath) : true;
    },
    dispose() {
      checker.dispose();
    },
  };
  if (inner.settleDiagnostics) {
    port.settleDiagnostics = (settle: DiagnosticsSettleOptions) =>
      inner.settleDiagnostics!(settle);
  }
  return port;
}

function mergeDiagnostics(
  base: readonly DiagnosticItem[],
  extra: readonly DiagnosticItem[],
): DiagnosticItem[] {
  const seen = new Set(base.map(diagnosticKey));
  const merged = [...base];
  for (const item of extra) {
    const key = diagnosticKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

/** Editors report TypeScript codes as `2304`, the language service as `TS2304`. */
function diagnosticKey(item: DiagnosticItem): string {
  return [
    item.path,
    item.startLine ?? '',
    item.startColumn ?? '',
    (item.code ?? '').replace(/^TS/i, ''),
  ].join('\u001f');
}
