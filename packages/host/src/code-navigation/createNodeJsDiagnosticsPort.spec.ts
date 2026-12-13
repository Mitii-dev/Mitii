import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createNodeJsDiagnosticsPort } from './createNodeJsDiagnosticsPort.js';

describe('createNodeJsDiagnosticsPort', () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports duplicate export as an error diagnostic', async () => {
    const root = mkdtempSync(join(tmpdir(), 'mitii-node-diag-'));
    dirs.push(root);
    writeFileSync(join(root, 'package.json'), '{"type":"module"}', 'utf8');
    writeFileSync(
      join(root, 'dup.js'),
      'export function foo() {}\nexport { foo };\n',
      'utf8',
    );

    const port = createNodeJsDiagnosticsPort({ workspaceRoot: root });
    const items = await port.readDiagnostics({
      workspaceRoot: root,
      paths: ['dup.js'],
    });

    expect(items.some((item) => item.severity === 'error')).toBe(true);
    expect(items[0]?.message).toMatch(/Duplicate export|SyntaxError/i);
  });

  it('returns no diagnostics for a clean module', async () => {
    const root = mkdtempSync(join(tmpdir(), 'mitii-node-diag-ok-'));
    dirs.push(root);
    writeFileSync(join(root, 'ok.js'), 'export function foo() { return 1; }\n', 'utf8');

    const port = createNodeJsDiagnosticsPort({ workspaceRoot: root });
    const items = await port.readDiagnostics({
      workspaceRoot: root,
      paths: ['ok.js'],
    });

    expect(items).toEqual([]);
  });

  it('reports a syntax error without running the file', async () => {
    const root = mkdtempSync(join(tmpdir(), 'mitii-node-diag-syntax-'));
    dirs.push(root);
    writeFileSync(join(root, 'bad.mjs'), 'const a = ;\n', 'utf8');

    const port = createNodeJsDiagnosticsPort({ workspaceRoot: root });
    const items = await port.readDiagnostics({
      workspaceRoot: root,
      paths: ['bad.mjs'],
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.severity).toBe('error');
    expect(items[0]?.message).toMatch(/SyntaxError/);
  });

  it('never executes the file it diagnoses', async () => {
    const root = mkdtempSync(join(tmpdir(), 'mitii-node-diag-noexec-'));
    dirs.push(root);
    const marker = join(root, 'ran.marker');
    writeFileSync(
      join(root, 'side-effect.mjs'),
      `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, 'ran');\n`,
      'utf8',
    );

    const port = createNodeJsDiagnosticsPort({ workspaceRoot: root });
    const items = await port.readDiagnostics({
      workspaceRoot: root,
      paths: ['side-effect.mjs'],
    });

    expect(items).toEqual([]);
    expect(existsSync(marker)).toBe(false);
  });
});
