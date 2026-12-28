import type { DiagnosticItem, DiagnosticsPort } from '@mitii/v8';
import { describe, expect, it, vi } from 'vitest';

import type { JavaScriptBindingChecker } from './createJavaScriptBindingChecker.js';
import { withJavaScriptBindingDiagnostics } from './withJavaScriptBindingDiagnostics.js';

const binding: DiagnosticItem = {
  path: 'src/auth.jsx',
  severity: 'error',
  message: "Cannot find name 'client'.",
  startLine: 3,
  startColumn: 21,
  source: 'typescript',
  code: 'TS2304',
};

function fakeChecker(items: DiagnosticItem[]): JavaScriptBindingChecker & {
  calls: string[][];
  disposed: boolean;
} {
  const fake = {
    calls: [] as string[][],
    disposed: false,
    check(paths: readonly string[]) {
      fake.calls.push([...paths]);
      return items;
    },
    dispose() {
      fake.disposed = true;
    },
  };
  return fake;
}

function innerPort(items: DiagnosticItem[], extra: Partial<DiagnosticsPort> = {}): DiagnosticsPort {
  return { readDiagnostics: async () => items, ...extra };
}

describe('withJavaScriptBindingDiagnostics', () => {
  it('adds binding errors to what the inner port reports', async () => {
    const lint: DiagnosticItem = { path: 'src/a.js', severity: 'warning', message: 'unused' };
    const checker = fakeChecker([binding]);
    const port = withJavaScriptBindingDiagnostics(innerPort([lint]), { workspaceRoot: '/w', checker });

    const items = await port.readDiagnostics({ workspaceRoot: '/w', paths: ['src/auth.jsx', 'src/a.js'] });

    expect(items).toEqual([lint, binding]);
    expect(checker.calls).toEqual([['src/auth.jsx', 'src/a.js']]);
  });

  it('does not repeat a finding the editor already reports with a bare code', async () => {
    const fromEditor: DiagnosticItem = { ...binding, source: 'ts', code: '2304' };
    const port = withJavaScriptBindingDiagnostics(innerPort([fromEditor]), {
      workspaceRoot: '/w',
      checker: fakeChecker([binding]),
    });

    expect(await port.readDiagnostics({ workspaceRoot: '/w', paths: ['src/auth.jsx'] })).toEqual([fromEditor]);
  });

  it('leaves workspace-wide reads to the inner port', async () => {
    const checker = fakeChecker([binding]);
    const port = withJavaScriptBindingDiagnostics(innerPort([]), { workspaceRoot: '/w', checker });

    expect(await port.readDiagnostics({ workspaceRoot: '/w' })).toEqual([]);
    expect(checker.calls).toEqual([]);
  });

  it('covers JavaScript files and defers other files to the inner port', () => {
    const narrow = withJavaScriptBindingDiagnostics(
      innerPort([], { coversFile: (path) => path.endsWith('.ts') }),
      { workspaceRoot: '/w', checker: fakeChecker([]) },
    );
    expect(narrow.coversFile?.('src/a.jsx')).toBe(true);
    expect(narrow.coversFile?.('src/a.cjs')).toBe(true);
    expect(narrow.coversFile?.('src/a.ts')).toBe(true);
    expect(narrow.coversFile?.('src/a.py')).toBe(false);

    const editor = withJavaScriptBindingDiagnostics(innerPort([]), {
      workspaceRoot: '/w',
      checker: fakeChecker([]),
    });
    expect(editor.coversFile?.('src/a.py')).toBe(true);
  });

  it('keeps the inner settle behaviour, and polling when the inner port has none', async () => {
    const settle = vi.fn(async () => {});
    const withSettle = withJavaScriptBindingDiagnostics(innerPort([], { settleDiagnostics: settle }), {
      workspaceRoot: '/w',
      checker: fakeChecker([]),
    });
    await withSettle.settleDiagnostics?.({ workspaceRoot: '/w', paths: ['a.js'] });
    expect(settle).toHaveBeenCalledWith({ workspaceRoot: '/w', paths: ['a.js'] });

    const withoutSettle = withJavaScriptBindingDiagnostics(innerPort([]), {
      workspaceRoot: '/w',
      checker: fakeChecker([]),
    });
    expect(withoutSettle.settleDiagnostics).toBeUndefined();
  });

  it('disposes the checker', () => {
    const checker = fakeChecker([]);
    withJavaScriptBindingDiagnostics(innerPort([]), { workspaceRoot: '/w', checker }).dispose();
    expect(checker.disposed).toBe(true);
  });
});
