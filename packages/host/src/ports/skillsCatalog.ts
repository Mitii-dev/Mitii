import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

import { resolveRuntimeFilename } from '../internal/resolveRuntimeFilename.js';

import {
  InMemorySkillsCatalog,
  type SkillBody,
  type SkillDescriptor,
  type SkillIndexEntry,
  type SkillsCatalogPort,
} from '@mitii/v8';

export type DiskSkillContentMode = 'metadata' | 'body';

export interface LoadDiskSkillsOptions {
  /**
   * Workspace root used for uploaded skills under
   * `<workspace>/.mitii/skills/<skill-id>/SKILL.md`.
   */
  workspaceRoot?: string;
  /**
   * Bundled skill directories shipped by a host or package. Each root may
   * contain either `SKILL.md` directly or child directories with skill files.
   */
  bundledRoots?: readonly string[];
  /** Extra roots for deployed/user-uploaded skill packs. */
  roots?: readonly string[];
  /** Include the SDK-bundled curated skill pack. Defaults to true. */
  includeBundled?: boolean;
  /**
   * Override the runtime filename used to locate adjacent bundled skill packs.
   * Hosts and tests use this when the engine bundle lives beside `skills/`.
   */
  runtimeFilename?: string;
  /**
   * `metadata` keeps injected prompt content tiny. `body` is available for
   * hosts that intentionally want full playbooks.
   */
  contentMode?: DiskSkillContentMode;
  includeDefaults?: boolean;
}

export interface DiskSkillManifest {
  id?: string;
  name?: string;
  title?: string;
  description?: string;
  intents?: readonly string[] | string;
  routes?: readonly string[] | string;
  tags?: readonly string[] | string;
  languages?: readonly string[] | string;
  projectKinds?: readonly string[] | string;
  priority?: number | string;
  conflictGroup?: string;
  alwaysApply?: boolean | string;
  /** `plan_draft` and/or `tool_loop`. Omitted = every stage. */
  stages?: readonly string[] | string;
  enabled?: boolean | string;
  when?: readonly string[] | string;
  instruction?: string;
  paths?: readonly string[] | string;
  sizeClass?: string;
  requireTagEvidence?: boolean | string;
  license?: string;
  compatibility?: readonly string[] | string;
  metadata?: unknown;
  'allowed-tools'?: readonly string[] | string;
  allowedTools?: readonly string[] | string;
}

interface ParsedSkillFile {
  manifest: DiskSkillManifest;
  body: string;
}

const SKILL_FILE_NAME = 'SKILL.md';
const DEFAULT_WORKSPACE_SKILLS_DIR = '.mitii/skills';
const VALID_ROUTES = new Set([
  'direct_answer',
  'repository_answer',
  'clarify',
  'diagnose',
  'plan',
  'execute',
]);

const VALID_STAGES = new Set(['plan_draft', 'tool_loop']);

export function createFileSystemSkillsCatalog(
  options: LoadDiskSkillsOptions = {},
): SkillsCatalogPort {
  return {
    async list(): Promise<readonly SkillDescriptor[]> {
      const diskSkills = await loadDiskSkills(options);
      if (options.includeDefaults === false) {
        return diskSkills;
      }
      return new InMemorySkillsCatalog(diskSkills).list();
    },
    async loadBody(id: string): Promise<SkillBody | undefined> {
      return loadDiskSkillBody(id, options);
    },
  };
}

export async function loadDiskSkills(
  options: LoadDiskSkillsOptions = {},
): Promise<readonly SkillDescriptor[]> {
  const roots = resolveSkillRoots(options);
  if (roots.length === 0) {
    return [];
  }

  const byId = new Map<string, SkillDescriptor>();
  for (const root of roots) {
    const files = await findSkillFiles([root]);
    const loaded = await Promise.all(
      files.map((file) =>
        loadSkillFile(file, options.contentMode ?? 'metadata'),
      ),
    );
    for (const skill of loaded) {
      if (skill) {
        byId.set(skill.id, skill);
      }
    }
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export async function loadDiskSkillBody(
  id: string,
  options: LoadDiskSkillsOptions = {},
): Promise<SkillBody | undefined> {
  const normalizedId = normalizeId(id);
  if (!normalizedId) {
    return undefined;
  }
  const roots = resolveSkillRoots(options);

  for (const root of roots) {
    const direct = join(root, normalizedId, SKILL_FILE_NAME);
    if (await isFile(direct)) {
      const raw = await readFile(direct, 'utf8');
      const { manifest, body } = parseSkillFile(raw);
      const index = buildSkillIndex(direct, manifest, body, 'metadata');
      if (index?.id === normalizedId) {
        const content =
          body.trim() ||
          index.content ||
          compactSkillContent({
            title: index.title,
            description: index.description ?? index.title,
            manifest: {},
          });
        return {
          content,
          resources: findSkillResources(direct),
        };
      }
    }
  }

  // Fallback for skills whose folder name differs from frontmatter name.
  let selected: { filePath: string; index: SkillIndexEntry; body: string } | undefined;
  for (const root of roots) {
    const files = await findSkillFiles([root]);
    for (const filePath of files) {
      const raw = await readFile(filePath, 'utf8');
      const { manifest, body } = parseSkillFile(raw);
      const index = buildSkillIndex(filePath, manifest, body, 'metadata');
      if (index?.id === normalizedId) {
        selected = { filePath, index, body };
      }
    }
  }
  if (!selected) {
    return undefined;
  }
  const body = selected.body.trim();
  const content =
    body ||
    selected.index.content ||
    compactSkillContent({
      title: selected.index.title,
      description: selected.index.description ?? selected.index.title,
      manifest: {},
    });
  return {
    content,
    resources: findSkillResources(selected.filePath),
  };
}

async function loadSkillFile(
  filePath: string,
  contentMode: DiskSkillContentMode,
): Promise<SkillDescriptor | undefined> {
  const raw = await readFile(filePath, 'utf8');
  const { manifest, body } = parseSkillFile(raw);
  return buildSkillIndex(filePath, manifest, body, contentMode);
}

function buildSkillIndex(
  filePath: string,
  manifest: DiskSkillManifest,
  body: string,
  contentMode: DiskSkillContentMode,
): SkillDescriptor | undefined {
  if (normalizeBoolean(manifest.enabled, true) === false) {
    return undefined;
  }
  const folderId = basename(resolve(filePath, '..'));
  const id = normalizeId(manifest.id ?? manifest.name ?? folderId);
  if (!id) {
    return undefined;
  }

  const title = cleanScalar(manifest.title ?? manifest.name ?? id) ?? id;
  const description =
    cleanScalar(manifest.description) ?? firstMeaningfulParagraph(body);
  if (!description) {
    return undefined;
  }

  const content =
    contentMode === 'body'
      ? body.trim() || compactSkillContent({ title, description, manifest })
      : compactSkillContent({ title, description, manifest, body });
  const stages = normalizeList(manifest.stages).filter((stage) =>
    VALID_STAGES.has(stage),
  ) as NonNullable<SkillDescriptor['stages']>;

  return {
    id,
    title,
    description,
    content,
    intents: normalizeList(manifest.intents),
    routes: normalizeList(manifest.routes).filter((route) =>
      VALID_ROUTES.has(route),
    ) as SkillDescriptor['routes'],
    tags: normalizeList(manifest.tags),
    paths: normalizeList(manifest.paths),
    languages: normalizeList(manifest.languages),
    projectKinds: normalizeList(manifest.projectKinds),
    priority: normalizePriority(manifest.priority),
    ...(cleanScalar(manifest.conflictGroup)
      ? { conflictGroup: cleanScalar(manifest.conflictGroup) }
      : {}),
    ...(normalizeSizeClass(manifest.sizeClass)
      ? { sizeClass: normalizeSizeClass(manifest.sizeClass) }
      : {}),
    ...(normalizeBoolean(manifest.requireTagEvidence, false)
      ? { requireTagEvidence: true }
      : {}),
    alwaysApply: normalizeBoolean(manifest.alwaysApply, false),
    ...(stages.length > 0 ? { stages } : {}),
    resources: findSkillResources(filePath),
  };
}

function findSkillResources(filePath: string): SkillBody['resources'] {
  const root = dirname(filePath);
  return {
    references: discoverRelativeFiles(root, 'references'),
    scripts: discoverRelativeFiles(root, 'scripts'),
  };
}

function discoverRelativeFiles(skillRoot: string, folder: string): string[] {
  const folderPath = join(skillRoot, folder);
  if (!existsSync(folderPath)) {
    return [];
  }
  try {
    return readdirSync(folderPath, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => `${folder}/${entry.name}`)
      .sort();
  } catch {
    return [];
  }
}

function resolveSkillRoots(options: LoadDiskSkillsOptions): string[] {
  const defaultBundled =
    options.includeBundled === false
      ? []
      : resolveDefaultBundledSkillsRoot(options)
        ? [resolveDefaultBundledSkillsRoot(options)!]
        : [];
  const roots = [
    ...defaultBundled,
    ...(options.bundledRoots ?? []),
    ...(options.workspaceRoot
      ? [join(options.workspaceRoot, DEFAULT_WORKSPACE_SKILLS_DIR)]
      : []),
    ...(options.roots ?? []),
  ];
  return [...new Set(roots.map((root) => resolve(root)))];
}

/**
 * Curated pack lives at `packages/sdk/skills/` (shipped beside `@mitii/sdk`).
 * Missing directory is fine — hosts may paste skills later.
 *
 * Must not call `createRequire(import.meta.url)` at module load: the VS Code
 * extension is esbuild-bundled as CJS where `import.meta.url` is undefined.
 */
function resolveDefaultBundledSkillsRoot(
  options: LoadDiskSkillsOptions = {},
): string | undefined {
  const adjacent = resolveAdjacentBundledSkillsRoot(options);
  if (adjacent) {
    return adjacent;
  }

  try {
    const runtimeFilename = options.runtimeFilename ?? resolveRuntimeFilename();
    const req = createRequire(runtimeFilename);
    const sdkEntry = req.resolve('@mitii/sdk');
    const sdkSkills = join(dirname(sdkEntry), '..', 'skills');
    return isBundledSkillPackRoot(sdkSkills) ? sdkSkills : undefined;
  } catch {
    return undefined;
  }
}

function resolveAdjacentBundledSkillsRoot(
  options: LoadDiskSkillsOptions = {},
): string | undefined {
  const here = dirname(options.runtimeFilename ?? resolveRuntimeFilename());
  // Hosts stage the SDK pack at dist/skills while the engine bundle lives in
  // dist/engine. Skip helper-only `skills/` directories that contain no SKILL.md.
  const candidates = [join(here, 'skills'), join(here, '..', 'skills')];
  return candidates.find((candidate) => isBundledSkillPackRoot(candidate));
}

function isBundledSkillPackRoot(candidate: string): boolean {
  if (!existsSync(candidate)) {
    return false;
  }
  try {
    if (existsSync(join(candidate, SKILL_FILE_NAME))) {
      return true;
    }
    return readdirSync(candidate, { withFileTypes: true }).some(
      (entry) =>
        entry.isDirectory() &&
        !entry.name.startsWith('.') &&
        existsSync(join(candidate, entry.name, SKILL_FILE_NAME)),
    );
  } catch {
    return false;
  }
}

async function findSkillFiles(roots: readonly string[]): Promise<string[]> {
  const found: string[] = [];
  for (const root of roots) {
    const rootStat = await safeStat(root);
    if (!rootStat) {
      continue;
    }
    if (rootStat.isFile() && basename(root) === SKILL_FILE_NAME) {
      found.push(root);
      continue;
    }
    if (!rootStat.isDirectory()) {
      continue;
    }

    const direct = join(root, SKILL_FILE_NAME);
    if (await isFile(direct)) {
      found.push(direct);
    }

    const entries = await readdir(root, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) {
        continue;
      }
      const candidate = join(root, entry.name, SKILL_FILE_NAME);
      if (await isFile(candidate)) {
        found.push(candidate);
      }
    }
  }
  return [...new Set(found)].sort();
}

async function isFile(path: string): Promise<boolean> {
  return (await safeStat(path))?.isFile() ?? false;
}

async function safeStat(path: string): Promise<Awaited<ReturnType<typeof stat>> | undefined> {
  try {
    return await stat(path);
  } catch {
    return undefined;
  }
}

function parseSkillFile(raw: string): ParsedSkillFile {
  if (!raw.startsWith('---')) {
    return { manifest: {}, body: raw };
  }
  const end = raw.indexOf('\n---', 3);
  if (end < 0) {
    return { manifest: {}, body: raw };
  }
  const yaml = raw.slice(3, end).trim();
  const body = raw.slice(end + 4).replace(/^\r?\n/, '');
  return { manifest: parseFrontmatter(yaml), body };
}

function parseFrontmatter(raw: string): DiskSkillManifest {
  const manifest: Record<string, unknown> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const separator = trimmed.indexOf(':');
    if (separator <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    manifest[key] = parseFrontmatterValue(value);
  }
  return manifest as DiskSkillManifest;
}

function parseFrontmatterValue(value: string): unknown {
  if (!value) {
    return '';
  }
  if (value.startsWith('[') && value.endsWith(']')) {
    return value
      .slice(1, -1)
      .split(',')
      .map((item) => unquote(item.trim()))
      .filter(Boolean);
  }
  if (value === 'true' || value === 'false') {
    return value === 'true';
  }
  if (/^\d+$/.test(value)) {
    return Number(value);
  }
  return unquote(value);
}

function unquote(value: string): string {
  return value.replace(/^['"]|['"]$/g, '').trim();
}

function compactSkillContent(params: {
  title: string;
  description: string;
  manifest: DiskSkillManifest;
  body?: string;
}): string {
  const lines = [
    `Skill: ${params.title}`,
    `Description: ${params.description}`,
  ];
  const when = normalizeList(params.manifest.when);
  if (when.length > 0) {
    lines.push(`Use when: ${when.join('; ')}`);
  }
  const instruction = cleanScalar(params.manifest.instruction);
  if (instruction) {
    lines.push(`Instruction: ${instruction}`);
  }
  const planningBlock = extractPlanningBlock(params.body ?? '');
  if (planningBlock) {
    lines.push(`Planning:\n${planningBlock}`);
  }
  return lines.join('\n');
}

function extractPlanningBlock(body: string): string | undefined {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((line) =>
    /^#{1,3}\s+(agent\s+discovery|planning|plan\s+template)\s*$/i.test(
      line.trim(),
    ),
  );
  if (start < 0) {
    return undefined;
  }

  const collected: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trimEnd();
    if (/^#{1,3}\s+\S/.test(trimmed)) {
      break;
    }
    collected.push(trimmed);
  }

  const compact = collected
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!compact || !/^[A-Za-z][\w -]{1,80}:\s*$/m.test(compact)) {
    return undefined;
  }
  return compact.length > 1_200 ? `${compact.slice(0, 1_197)}...` : compact;
}

function normalizeId(value: unknown): string | undefined {
  const id = cleanScalar(value)
    ?.toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return id || undefined;
}

function normalizeList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => cleanScalar(item))
      .filter((item): item is string => Boolean(item));
  }
  return cleanScalar(value)
    ?.split(',')
    .map((item) => item.trim())
    .filter(Boolean) ?? [];
}

function normalizePriority(value: unknown): number {
  const numeric =
    typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(numeric) && numeric >= 0 ? Math.floor(numeric) : 100;
}

function normalizeSizeClass(value: unknown): 'S' | 'M' | 'L' | undefined {
  const raw = cleanScalar(value)?.toUpperCase();
  if (raw === 'S' || raw === 'M' || raw === 'L') {
    return raw;
  }
  return undefined;
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.toLowerCase();
    if (normalized === 'true') {
      return true;
    }
    if (normalized === 'false') {
      return false;
    }
  }
  return fallback;
}

function cleanScalar(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const cleaned = String(value).trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function firstMeaningfulParagraph(body: string): string | undefined {
  return body
    .split(/\n\s*\n/)
    .map((paragraph) =>
      paragraph
        .replace(/^#+\s+/gm, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .find((paragraph) => paragraph.length > 0);
}
