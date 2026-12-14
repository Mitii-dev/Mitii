/**
 * Adapter: MemoryPipeline.commit → RuntimeMemoryCommitPort (S11-MEM).
 */

import {
  MEMORY_SCHEMA_VERSION,
  type MemoryPipeline,
  type MemoryScope,
} from "../../../modules/memory";
import type { RuntimeMemoryCommitPort } from "../../ports/RuntimeMemoryCommitPort";

export interface CreateMemoryPipelineCommitOptions {
  pipeline: MemoryPipeline;
  /** Default workspace scope when callers omit ids. */
  defaultWorkspaceId?: string;
}

function scopeFor(
  input: { workspaceId?: string; projectId?: string },
  defaultWorkspaceId?: string,
): MemoryScope {
  return input.projectId
    ? { kind: "project", projectId: input.projectId }
    : {
        kind: "workspace",
        workspaceId:
          input.workspaceId?.trim() || defaultWorkspaceId || "runtime",
      };
}

export function createMemoryPipelineCommit(
  options: CreateMemoryPipelineCommitOptions,
): RuntimeMemoryCommitPort {
  return {
    async commit(input) {
      const scope = scopeFor(input, options.defaultWorkspaceId);

      try {
        const result = await options.pipeline.commit({
          schemaVersion: MEMORY_SCHEMA_VERSION,
          content: input.content,
          scope,
          tags: [...(input.tags ?? ["runtime_finish"])],
          files: [...(input.files ?? [])],
          title: input.title,
          source: input.source ?? "runtime",
          type: input.type ?? "fact",
          privacy: input.privacy ?? "private",
          importance: input.pinned ? 9 : 6,
          ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
          ...(input.claimKey ? { claimKey: input.claimKey } : {}),
          ...(input.applicability ? { applicability: input.applicability } : {}),
        });
        return {
          ok: result.status === "committed",
          memoryId: result.memoryId,
          reasonCodes: [
            result.status === "committed"
              ? "memory_pipeline_committed"
              : `memory_pipeline_commit_${result.status}`,
            ...result.reasonCodes.map(String),
          ],
        };
      } catch (error) {
        return {
          ok: false,
          reasonCodes: [
            "memory_pipeline_commit_failed",
            error instanceof Error ? error.message.slice(0, 80) : "unknown",
          ],
        };
      }
    },
    async pruneResidue(input) {
      const scope = scopeFor(input, options.defaultWorkspaceId);
      try {
        const forgotten = await options.pipeline.forget({
          schemaVersion: MEMORY_SCHEMA_VERSION,
          scope,
          pruneResidue: true,
          ...(input.now ? { now: input.now } : {}),
        });
        await options.pipeline.consolidate({
          schemaVersion: MEMORY_SCHEMA_VERSION,
          scope,
          ...(input.now ? { now: input.now } : {}),
        });
        return {
          forgotten: forgotten.forgottenIds.length,
          reasonCodes: [
            "memory_residue_pruned",
            ...forgotten.reasonCodes.map(String),
          ],
        };
      } catch (error) {
        return {
          forgotten: 0,
          reasonCodes: [
            "memory_residue_prune_failed",
            error instanceof Error ? error.message.slice(0, 80) : "unknown",
          ],
        };
      }
    },
  };
}
