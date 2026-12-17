/**
 * Extension → CSS modifier for explorer file icons.
 * Pure lookup table — no network, no image decode.
 */

export type FileIconKind =
  | 'ts'
  | 'js'
  | 'json'
  | 'md'
  | 'css'
  | 'html'
  | 'svg'
  | 'image'
  | 'python'
  | 'rust'
  | 'go'
  | 'java'
  | 'shell'
  | 'yaml'
  | 'toml'
  | 'sql'
  | 'docker'
  | 'git'
  | 'lock'
  | 'config'
  | 'test'
  | 'default';

const BY_EXT: Record<string, FileIconKind> = {
  ts: 'ts',
  tsx: 'ts',
  mts: 'ts',
  cts: 'ts',
  js: 'js',
  jsx: 'js',
  mjs: 'js',
  cjs: 'js',
  json: 'json',
  jsonc: 'json',
  json5: 'json',
  md: 'md',
  mdx: 'md',
  markdown: 'md',
  css: 'css',
  scss: 'css',
  sass: 'css',
  less: 'css',
  html: 'html',
  htm: 'html',
  svg: 'svg',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  ico: 'image',
  py: 'python',
  pyi: 'python',
  rs: 'rust',
  go: 'go',
  java: 'java',
  kt: 'java',
  kts: 'java',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  fish: 'shell',
  ps1: 'shell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  sql: 'sql',
  graphql: 'config',
  gql: 'config',
  dockerfile: 'docker',
  env: 'config',
  ini: 'config',
  conf: 'config',
  cfg: 'config',
  lock: 'lock',
};

const BY_NAME: Record<string, FileIconKind> = {
  'package.json': 'json',
  'package-lock.json': 'lock',
  'pnpm-lock.yaml': 'lock',
  'yarn.lock': 'lock',
  'bun.lock': 'lock',
  'bun.lockb': 'lock',
  'cargo.lock': 'lock',
  'cargo.toml': 'toml',
  'tsconfig.json': 'ts',
  'jsconfig.json': 'js',
  dockerfile: 'docker',
  'docker-compose.yml': 'docker',
  'docker-compose.yaml': 'docker',
  '.gitignore': 'git',
  '.gitattributes': 'git',
  '.gitmodules': 'git',
  '.env': 'config',
  '.env.local': 'config',
  '.env.example': 'config',
  makefile: 'shell',
  'readme.md': 'md',
};

const TEST_RE = /\.(?:test|spec|e2e)\.[cm]?[jt]sx?$/i;

/** Icon kind for a file name (case-insensitive). Folders are not mapped. */
export function fileIconKind(name: string): FileIconKind {
  const base = name.trim();
  if (!base) return 'default';
  const lower = base.toLowerCase();
  if (BY_NAME[lower]) return BY_NAME[lower]!;
  if (TEST_RE.test(lower)) return 'test';
  const dot = lower.lastIndexOf('.');
  if (dot <= 0) return 'default';
  return BY_EXT[lower.slice(dot + 1)] ?? 'default';
}
