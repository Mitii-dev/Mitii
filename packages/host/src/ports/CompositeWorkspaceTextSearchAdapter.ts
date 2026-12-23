/**
 * Prefer FTS for simple literal queries when every hit is still fresh on disk;
 * otherwise ripgrep (+ FS fallback).
 */

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

import type {
  WorkspaceTextSearchPort,
  WorkspaceTextSearchRequest,
  WorkspaceTextSearchResult,
} from '@mitii/sdk';

import { INDEX_DB_FILE } from '../indexing/indexArtifactPaths.js';
import type { OpenHostSqliteDatabase } from '../sqlite/types.js';

export class CompositeWorkspaceTextSearchAdapter
  implements WorkspaceTextSearchPort
{
  constructor(
    private readonly primary: WorkspaceTextSearchPort,
    private readonly options: {
      openDatabase?: OpenHostSqliteDatabase;
    } = {},
  ) {}

  public async search(
    request: WorkspaceTextSearchRequest,
  ): Promise<WorkspaceTextSearchResult> {
    if (request.mode === 'literal' && this.options.openDatabase) {
      const fts = this.tryFts(request);
      if (fts && fts.matches.length > 0) {
        return fts;
      }
    }
    return this.primary.search(request);
  }

  private tryFts(
    request: WorkspaceTextSearchRequest,
  ): WorkspaceTextSearchResult | undefined {
    const dbPath = join(request.workspaceRoot, '.mitii', INDEX_DB_FILE);
    if (!existsSync(dbPath)) return undefined;

    let database: {
      prepare: (sql: string) => { all: (...args: unknown[]) => unknown[] };
      close?: () => void;
    };
    try {
      if (this.options.openDatabase) {
        database = this.options.openDatabase(dbPath, {
          readonly: true,
        }) as typeof database;
      } else {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const Database = require('better-sqlite3') as new (
          path: string,
          options?: { readonly?: boolean; fileMustExist?: boolean },
        ) => typeof database;
        database = new Database(dbPath, {
          readonly: true,
          fileMustExist: true,
        });
      }
    } catch {
      return undefined;
    }

    try {
      const token = sanitizeFtsQuery(request.query);
      if (!token) return undefined;

      const likePrefix = request.searchRootRelative
        .replace(/\\/g, '/')
        .replace(/\*$/, '');
      const rows = database
        .prepare(
          `
          SELECT c.relative_path AS path, c.start_line AS line,
                 substr(c.content, 1, 500) AS text,
                 d.indexed_at AS indexedAt
          FROM text_index_fts f
          JOIN text_index_chunks c
            ON c.workspace = f.workspace AND c.id = f.chunk_id
          LEFT JOIN text_index_documents d
            ON d.workspace = c.workspace
           AND d.root_id = c.root_id
           AND d.relative_path = c.relative_path
          WHERE text_index_fts MATCH ?
            AND (? = '' OR c.relative_path = ? OR c.relative_path LIKE ?)
          LIMIT ?
          `,
        )
        .all(
          token,
          likePrefix === '.' ? '' : likePrefix,
          likePrefix,
          `${likePrefix}/%`,
          request.maxMatches,
        ) as Array<{
          path: string;
          line: number;
          text: string;
          indexedAt: number | null;
        }>;

      const granted = rows.filter((row) =>
        isPathWithinGrant(row.path, request.pathScopes),
      );
      if (hasStaleIndexedFile(request.workspaceRoot, granted)) return undefined;

      const matches = granted
        .map((row) => ({
          path: row.path,
          line: Number(row.line) || 1,
          text: String(row.text ?? '').split(/\r?\n/)[0] ?? '',
        }));

      if (matches.length === 0) return undefined;
      return {
        matches,
        truncated: matches.length >= request.maxMatches,
        backend: 'fts',
      };
    } catch {
      return undefined;
    } finally {
      try {
        database.close?.();
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Indexed text is only served while every matched file is unchanged on disk:
 * a deleted file or one modified after it was indexed sends the query to the
 * live search instead of returning stale lines.
 */
export function hasStaleIndexedFile(
  workspaceRoot: string,
  rows: ReadonlyArray<{ path: string; indexedAt: number | null }>,
): boolean {
  const checked = new Map<string, boolean>();
  for (const row of rows) {
    if (checked.has(row.path)) {
      if (checked.get(row.path)) return true;
      continue;
    }
    let stale = true;
    try {
      const stat = statSync(join(workspaceRoot, row.path));
      stale =
        !stat.isFile() ||
        typeof row.indexedAt !== 'number' ||
        Math.floor(stat.mtimeMs) > row.indexedAt;
    } catch {
      stale = true;
    }
    checked.set(row.path, stale);
    if (stale) return true;
  }
  return false;
}

function sanitizeFtsQuery(query: string): string | undefined {
  const cleaned = query
    .replace(/["'*:(){}[\]^~]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .map((part) => `"${part}"`)
    .join(' ');
  return cleaned.length > 0 ? cleaned : undefined;
}

function isPathWithinGrant(
  relativePath: string,
  pathScopes: readonly string[],
): boolean {
  if (pathScopes.includes('.')) return true;
  return pathScopes.some(
    (scope) =>
      relativePath === scope || relativePath.startsWith(`${scope}/`),
  );
}
