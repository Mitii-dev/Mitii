import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createHostLanguageServices } from './createHostLanguageServices.js';

const CLIENT = 'const client = { get: async (path) => ({ data: path }) };\nexport default client;\n';
const AUTH_WITHOUT_IMPORT =
  'export async function fetchMe() {\n  const res = await client.get("/auth/me");\n  return res.data;\n}\nexport const View = () => <p>me</p>;\n';

describe('createHostLanguageServices — JavaScript binding errors', () => {
  it('reports an unimported name in a .jsx file when the project has no tsconfig', () => {
    return withWorkspace(async (workspaceRoot) => {
      await writeFile(join(workspaceRoot, 'src/api/client.js'), CLIENT);
      await writeFile(join(workspaceRoot, 'src/auth.jsx'), AUTH_WITHOUT_IMPORT);
      const services = createHostLanguageServices({ workspaceRoot, lspServers: [] });
      try {
        const items = await services.diagnostics?.readDiagnostics({
          workspaceRoot,
          paths: ['src/auth.jsx', 'src/api/client.js'],
        });
        expect(items).toEqual([
          expect.objectContaining({ path: 'src/auth.jsx', code: 'TS2304', startLine: 2 }),
        ]);
        expect(services.diagnostics?.coversFile?.('src/auth.jsx')).toBe(true);
        expect(services.diagnostics?.coversFile?.('src/main.py')).toBe(false);
      } finally {
        services.dispose();
      }
    });
  });

  it('reports it in a TypeScript project whose tsconfig does not check JavaScript', () => {
    return withWorkspace(async (workspaceRoot) => {
      await writeFile(
        join(workspaceRoot, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', noEmit: true },
          include: ['src'],
        }),
      );
      await writeFile(join(workspaceRoot, 'src/index.ts'), 'export const ok: number = 1;\n');
      await writeFile(join(workspaceRoot, 'src/api/client.js'), CLIENT);
      await writeFile(join(workspaceRoot, 'src/auth.jsx'), AUTH_WITHOUT_IMPORT);
      const services = createHostLanguageServices({ workspaceRoot, lspServers: [] });
      try {
        expect(services.capability.reason).toBe('typescript_language_service');
        const items = await services.diagnostics?.readDiagnostics({
          workspaceRoot,
          paths: ['src/auth.jsx', 'src/index.ts'],
        });
        expect(items?.filter((item) => item.code === 'TS2304')).toEqual([
          expect.objectContaining({ path: 'src/auth.jsx', startLine: 2 }),
        ]);
        expect(services.diagnostics?.coversFile?.('src/index.ts')).toBe(true);
        expect(services.diagnostics?.coversFile?.('styles/app.css')).toBe(false);
      } finally {
        services.dispose();
      }
    });
  });

  it('reports one finding when the project already type-checks JavaScript', () => {
    return withWorkspace(async (workspaceRoot) => {
      await writeFile(
        join(workspaceRoot, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'Bundler',
            jsx: 'preserve',
            allowJs: true,
            checkJs: true,
            noEmit: true,
          },
          include: ['src'],
        }),
      );
      await writeFile(join(workspaceRoot, 'src/api/client.js'), CLIENT);
      await writeFile(join(workspaceRoot, 'src/auth.jsx'), AUTH_WITHOUT_IMPORT);
      const services = createHostLanguageServices({ workspaceRoot, lspServers: [] });
      try {
        const items = await services.diagnostics?.readDiagnostics({
          workspaceRoot,
          paths: ['src/auth.jsx'],
        });
        expect(items?.filter((item) => item.code === 'TS2304')).toHaveLength(1);
      } finally {
        services.dispose();
      }
    });
  });
});

async function withWorkspace(run: (workspaceRoot: string) => Promise<void>): Promise<void> {
  const workspaceRoot = await mkdtemp(join(tmpdir(), 'mitii-lang-js-'));
  await mkdir(join(workspaceRoot, 'src/api'), { recursive: true });
  try {
    await run(workspaceRoot);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
}
