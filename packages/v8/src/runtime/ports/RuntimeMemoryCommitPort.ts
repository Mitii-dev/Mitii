/**
 * Finish-time memory commit port (S11-MEM) — modules own persistence.
 */

export interface RuntimeMemoryCommitInput {
  content: string;
  workspaceId?: string;
  projectId?: string;
  tags?: readonly string[];
  files?: readonly string[];
  title?: string;
  runId?: string;
  type?: "pattern" | "preference" | "architecture" | "bug" | "workflow" | "fact";
  pinned?: boolean;
  claimKey?: string;
  source?: string;
  privacy?: "private" | "shareable";
  applicability?: { fileHashes: Record<string, string> };
}

export interface RuntimeMemoryCommitResult {
  ok: boolean;
  memoryId?: string;
  reasonCodes: string[];
}

export interface RuntimeMemoryCommitPort {
  commit(input: RuntimeMemoryCommitInput): Promise<RuntimeMemoryCommitResult>;
  /** Forget unused finish residue and consolidate the scoped store. */
  pruneResidue?(input: {
    workspaceId?: string;
    projectId?: string;
    now?: string;
  }): Promise<{ forgotten: number; reasonCodes: string[] }>;
}
