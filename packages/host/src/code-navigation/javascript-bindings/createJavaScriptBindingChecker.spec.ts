import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createJavaScriptBindingChecker } from './createJavaScriptBindingChecker.js';

const dirs: string[] = [];
const checkers: Array<{ dispose(): void }> = [];

function workspace(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'mitii-js-bindings-'));
  dirs.push(root);
  for (const [path, content] of Object.entries(files)) {
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content, 'utf8');
  }
  return root;
}

function check(root: string, paths: string[], runtimeGlobals?: ReadonlySet<string>) {
  const checker = createJavaScriptBindingChecker({
    workspaceRoot: root,
    ...(runtimeGlobals ? { runtimeGlobals } : {}),
  });
  checkers.push(checker);
  return checker.check(paths);
}

const CLIENT_MODULE = [
  'import axios from "axios";',
  'const client = axios.create({ baseURL: "https://example.test" });',
  'export default client;',
  '',
].join('\n');

const AUTH_WITHOUT_IMPORT = [
  'import { useEffect, useState } from "react";',
  'export async function fetchMe() {',
  '  const res = await client.get("/auth/me");',
  '  return res.data;',
  '}',
  'export function AuthProvider({ children }) {',
  '  const [user, setUser] = useState(null);',
  '  useEffect(() => { fetchMe().then(setUser); }, []);',
  '  return <section data-user={user?.id}>{children}</section>;',
  '}',
  '',
].join('\n');

afterEach(() => {
  for (const checker of checkers.splice(0)) checker.dispose();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('createJavaScriptBindingChecker', () => {
  it('reports a name used in a .jsx file that is never declared or imported', () => {
    const root = workspace({
      'src/api/client.js': CLIENT_MODULE,
      'src/auth.jsx': AUTH_WITHOUT_IMPORT,
    });

    const items = check(root, ['src/auth.jsx', 'src/api/client.js']);

    expect(items).toEqual([
      expect.objectContaining({
        path: 'src/auth.jsx',
        severity: 'error',
        code: 'TS2304',
        startLine: 3,
        message: "Cannot find name 'client'.",
      }),
    ]);
  });

  it('reports nothing once the name is imported', () => {
    const root = workspace({
      'src/api/client.js': CLIENT_MODULE,
      'src/auth.jsx': `import client from "./api/client.js";\n${AUTH_WITHOUT_IMPORT}`,
    });

    expect(check(root, ['src/auth.jsx', 'src/api/client.js'])).toEqual([]);
  });

  it('sees an edit made after the first check', () => {
    const root = workspace({
      'src/api/client.js': CLIENT_MODULE,
      'src/auth.jsx': AUTH_WITHOUT_IMPORT,
    });
    const checker = createJavaScriptBindingChecker({ workspaceRoot: root });
    checkers.push(checker);
    expect(checker.check(['src/auth.jsx'])).toHaveLength(1);

    const file = join(root, 'src/auth.jsx');
    writeFileSync(file, `import client from "./api/client.js";\n${AUTH_WITHOUT_IMPORT}`, 'utf8');
    const later = new Date(Date.now() + 5_000);
    utimesSync(file, later, later);

    expect(checker.check(['src/auth.jsx'])).toEqual([]);
  });

  it('suggests the near name for a misspelled global', () => {
    const root = workspace({ 'src/a.js': 'export const w = windo.location;\n' });

    expect(check(root, ['src/a.js'])).toEqual([
      expect.objectContaining({ code: 'TS2552', message: expect.stringContaining("Did you mean 'window'?") }),
    ]);
  });

  it('accepts browser globals, runtime globals, and CommonJS wrapper names', () => {
    const root = workspace({
      'src/browser.js': 'export const x = [window.location, localStorage.getItem("k"), fetch, document.title];\n',
      'src/node.cjs': [
        'const path = require("node:path");',
        'module.exports = { here: path.join(__dirname, __filename), env: process.env.HOME };',
        'exports.later = () => setImmediate(() => Buffer.from("x"));',
        'global.flag = true;',
        '',
      ].join('\n'),
    });

    expect(check(root, ['src/browser.js', 'src/node.cjs'])).toEqual([]);
  });

  it('never reports inferred-type opinions', () => {
    const root = workspace({
      'src/Card.jsx': 'export function Card({ title, children }) { return <div>{title}{children}</div>; }\n',
      'src/App.jsx': [
        'import { Card } from "./Card.jsx";',
        'export function App() {',
        '  const n = 1;',
        '  n.toUpperCase;',
        '  return <Card />;',
        '}',
        '',
      ].join('\n'),
    });

    expect(check(root, ['src/App.jsx', 'src/Card.jsx'])).toEqual([]);
  });

  it('reports a relative import of a file that does not exist, but not assets or packages', () => {
    const root = workspace({
      'src/logo.svg': '<svg/>',
      'src/main.js': [
        'import logo from "./logo.svg";',
        'import "./styles.css";',
        'import missing from "./helpers/missing.js";',
        'import pkg from "not-installed-package";',
        'export const all = [logo, missing, pkg];',
        '',
      ].join('\n'),
    });

    expect(check(root, ['src/main.js'])).toEqual([
      expect.objectContaining({
        code: 'TS2307',
        startLine: 3,
        message: expect.stringContaining('./helpers/missing.js'),
      }),
    ]);
  });

  it('reports members a workspace ES module does not export', () => {
    const root = workspace({
      'src/lib.js': 'export const a = 1;\n',
      'src/use.js': [
        'import def from "./lib.js";',
        'import { a, nope } from "./lib.js";',
        'export { gone } from "./lib.js";',
        'export const all = [def, a, nope];',
        '',
      ].join('\n'),
    });

    const codes = check(root, ['src/use.js']).map((item) => `${item.code}@${item.startLine}`);

    expect(codes.sort()).toEqual(['TS1192@1', 'TS2305@2', 'TS2305@3']);
  });

  it('does not judge CommonJS exports, which can be assigned dynamically', () => {
    const root = workspace({
      'src/cjs.cjs': 'for (const name of ["a", "b"]) module.exports[name] = name;\n',
      'src/use.js': 'import { a } from "./cjs.cjs";\nexport const x = a;\n',
    });

    expect(check(root, ['src/use.js'])).toEqual([]);
  });

  it('reports JSX syntax errors, and leaves plain JS syntax to Node', () => {
    const root = workspace({
      'src/broken.jsx': 'export const A = () => <div><span></div>;\n',
      'src/broken.js': 'export const a = ;\nconst b = missingName;\n',
    });

    const items = check(root, ['src/broken.jsx', 'src/broken.js']);

    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.path === 'src/broken.jsx')).toBe(true);
  });

  it('accepts runner globals declared by installed type packages', () => {
    const root = workspace({
      'node_modules/vitest/package.json': '{"name":"vitest","version":"1.0.0"}',
      'node_modules/vitest/globals.d.ts': 'declare global { const expect: (v: unknown) => any; const vi: any; }\nexport {};\n',
      'node_modules/@types/jest/package.json': '{"name":"@types/jest","version":"1.0.0","types":"index.d.ts"}',
      'node_modules/@types/jest/index.d.ts': 'declare var beforeEach: (fn: () => void) => void;\n',
      'test/a.test.js': 'beforeEach(() => {});\nexpect(vi).toBeDefined();\n',
    });

    expect(check(root, ['test/a.test.js'], new Set())).toEqual([]);
  });

  it('reports runner globals when no installed package declares them', () => {
    const root = workspace({ 'test/a.test.js': 'expect(1).toBe(1);\n' });

    expect(check(root, ['test/a.test.js'], new Set())).toEqual([
      expect.objectContaining({ code: 'TS2304', message: "Cannot find name 'expect'." }),
    ]);
  });

  it('ignores non-JavaScript paths, missing files, and paths outside the workspace', () => {
    const root = workspace({ 'src/a.ts': 'const x: number = missingName;\n', 'README.md': '# x\n' });

    expect(check(root, ['src/a.ts', 'README.md', 'src/gone.js', '../outside.js'])).toEqual([]);
  });

  it('never executes the file it checks', () => {
    const root = workspace({});
    const marker = join(root, 'ran.marker');
    writeFileSync(
      join(root, 'side-effect.mjs'),
      `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, 'ran');\n`,
      'utf8',
    );

    expect(check(root, ['side-effect.mjs'])).toEqual([]);
    expect(existsSync(marker)).toBe(false);
  });
});
