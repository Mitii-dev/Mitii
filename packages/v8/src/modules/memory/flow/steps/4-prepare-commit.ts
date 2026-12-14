import { createHash } from "node:crypto";

import type { MemoryCommitParsedInput, MemoryFact } from "../../contracts";
import { deriveConcepts } from "../../helpers/deriveConcepts";
import { linkEntityNotes } from "../../helpers/extract/linkEntityNotes";
import { MemoryContentPolicy } from "../../rules/contentPolicy";
import { redactMemoryContent } from "../../helpers/privacy";
import { MEMORY_THRESHOLDS } from "../../rules";

export type PreparedMemoryCommit =
  | {
      ok: true;
      fact: MemoryFact;
      superseded?: MemoryFact;
      reinforced: boolean;
      redacted: boolean;
    }
  | { ok: false; reason: "retention" | "empty" | "duplicate" | "invalid_correction" };

/**
 * Apply privacy, fingerprint, reinforce, and supersede policy before persist.
 */
export function prepareMemoryCommit(params: {
  input: MemoryCommitParsedInput;
  id: string;
  now: Date;
  existing?: readonly MemoryFact[];
}): PreparedMemoryCommit {
  const redacted = redactMemoryContent(params.input.content.trim());
  const content = redacted.content.trim();
  if (!content || isOnlyRedaction(content)) {
    return { ok: false, reason: "empty" };
  }

  let expiresAt = params.input.expiresAt;
  if (expiresAt && new Date(expiresAt).getTime() <= params.now.getTime()) {
    return { ok: false, reason: "retention" };
  }

  const createdAt = params.now.toISOString();
  const contentHash = fingerprintContent(content);
  const scoped = (params.existing ?? []).filter(
    (fact) =>
      fact.isLatest !== false && scopesEqual(fact.scope, params.input.scope),
  );

  const exact = scoped.find((fact) => fact.contentHash === contentHash &&
    fact.privacy === params.input.privacy && fact.scope.userId === params.input.scope.userId &&
    JSON.stringify(fact.applicability) === JSON.stringify(params.input.applicability) &&
    (!fact.expiresAt || Date.parse(fact.expiresAt) > params.now.getTime()));
  if (exact && !params.input.replacesId) {
    const ageMs = params.now.getTime() - Date.parse(exact.createdAt);
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < MEMORY_THRESHOLDS.dedupWindowMs) {
      return { ok: false, reason: "duplicate" };
    }
    return {
      ok: true,
      fact: {
        ...exact,
        content,
        accessCount: exact.accessCount + 1,
        lastAccessedAt: createdAt,
        accessLog: [...exact.accessLog, createdAt].slice(
          -MEMORY_THRESHOLDS.maxAccessLog,
        ),
        importance: Math.max(exact.importance, params.input.importance),
        sourceIds: [...new Set([...exact.sourceIds, ...params.input.sourceIds])],
        contentHash,
      },
      reinforced: true,
      redacted: redacted.redacted,
    };
  }

  const claimMatch =
    !params.input.replacesId && params.input.claimKey
      ? scoped.find(
          (row) =>
            row.claimKey === params.input.claimKey &&
            row.scope.userId === params.input.scope.userId &&
            row.privacy === params.input.privacy,
        )
      : undefined;
  if (claimMatch && claimMatch.contentHash === contentHash) {
    return {
      ok: true,
      fact: {
        ...claimMatch,
        content,
        accessCount: claimMatch.accessCount + 1,
        lastAccessedAt: createdAt,
        accessLog: [...claimMatch.accessLog, createdAt].slice(
          -MEMORY_THRESHOLDS.maxAccessLog,
        ),
        importance: Math.max(claimMatch.importance, params.input.importance),
        sourceIds: [...new Set([...claimMatch.sourceIds, ...params.input.sourceIds])],
        contentHash,
        ...(params.input.pinned !== undefined ? { pinned: params.input.pinned } : {}),
      },
      reinforced: true,
      redacted: redacted.redacted,
    };
  }

  const superseded = params.input.replacesId
    ? scoped.find(row => row.id === params.input.replacesId && row.scope.userId === params.input.scope.userId &&
      row.privacy === params.input.privacy)
    : claimMatch;
  if (params.input.replacesId && !superseded) return { ok: false, reason: "invalid_correction" };

  const linked = linkEntityNotes({
    content,
    files: params.input.files,
  });
  const concepts = deriveConcepts({
    tags: params.input.tags,
    concepts: [...params.input.concepts, ...linked.entities],
    title: params.input.title,
    content,
  });

  const title =
    params.input.title ??
    (content.length > 80 ? `${content.slice(0, 79)}…` : content);

  return {
    ok: true,
    fact: new MemoryContentPolicy().fact({
      id: params.id,
      content,
      scope: params.input.scope,
      tags: [...new Set([...params.input.tags, ...linked.tags])],
      privacy: params.input.privacy,
      createdAt,
      ...(expiresAt ? { expiresAt } : {}),
      source: params.input.source,
      type: params.input.type,
      title,
      concepts,
      files: linked.files.length > 0 ? linked.files : [...params.input.files],
      importance: params.input.importance,
      sourceIds: [...params.input.sourceIds],
      version: superseded ? (superseded.version ?? 1) + 1 : 1,
      isLatest: true,
      supersedes: superseded ? [superseded.id] : [],
      contentHash,
      accessCount: 0,
      accessLog: [],
      ...(params.input.pinned !== undefined ? { pinned: params.input.pinned } : {}),
      ...(params.input.claimKey ? { claimKey: params.input.claimKey } : {}),
      ...(params.input.evidence ? { evidence: params.input.evidence } : {}),
      ...(params.input.applicability ? { applicability: params.input.applicability } : {}),
    }),
    superseded: superseded
      ? { ...superseded, isLatest: false }
      : undefined,
    reinforced: false,
    redacted: redacted.redacted,
  };
}

export function fingerprintContent(content: string): string {
  return createHash("sha256")
    .update(content.trim())
    .digest("hex")
    .slice(0, 16);
}

function isOnlyRedaction(content: string): boolean {
  return /^\[REDACTED(?:_SECRET)?\](?:\s*\[REDACTED(?:_SECRET)?\])*$/.test(
    content,
  );
}

function scopesEqual(
  left: MemoryFact["scope"],
  right: MemoryFact["scope"],
): boolean {
  if (left.kind !== right.kind) {
    return false;
  }
  if (left.kind === "user") {
    return left.userId === right.userId;
  }
  if (left.kind === "workspace") {
    return left.workspaceId === right.workspaceId;
  }
  return left.projectId === right.projectId;
}
