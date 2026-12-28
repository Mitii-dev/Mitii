import type { WorkspaceFileSystemPort } from "../../contracts";
import type { MutationTransactionRegistry } from "../../internal/mutation";

/** One file a successful mutation call changed. `null` = absent. */
export interface AppliedMutationFile {
  path: string;
  before: string | null;
  after: string | null;
}

export interface AppliedMutation {
  callId: string;
  toolName: string;
  files: readonly AppliedMutationFile[];
}

/** Host observer for applied file mutations. Display only. */
export type AppliedMutationObserver = (mutation: AppliedMutation) => void;

const MAX_OBSERVED_FILES = 12;
const MAX_OBSERVED_CHARS = 400_000;

/**
 * Report before/after contents of a checkpointed mutation. Never throws:
 * an observer failure must not affect the tool result.
 */
export async function observeAppliedMutation(params: {
  observer: AppliedMutationObserver;
  callId: string;
  toolName: string;
  output: unknown;
  transactions: MutationTransactionRegistry;
  fileSystem: WorkspaceFileSystemPort;
}): Promise<void> {
  try {
    const output = params.output as
      | { checkpointId?: unknown; dryRun?: unknown }
      | null
      | undefined;
    if (!output || typeof output.checkpointId !== "string" || output.dryRun === true) {
      return;
    }
    const checkpoint = params.transactions.get(output.checkpointId);
    if (!checkpoint) return;

    const files: AppliedMutationFile[] = [];
    for (const snapshot of checkpoint.files) {
      if (files.length >= MAX_OBSERVED_FILES) break;
      if (snapshot.kind === "directory") continue;
      const before = snapshot.kind === "existing" ? snapshot.content : null;
      let after: string | null = null;
      try {
        const read = await params.fileSystem.readFile(
          params.fileSystem.resolve(checkpoint.workspaceRoot, snapshot.relativePath),
        );
        after = read.content;
      } catch {
        after = null;
      }
      if (before === after) continue;
      if ((before?.length ?? 0) > MAX_OBSERVED_CHARS || (after?.length ?? 0) > MAX_OBSERVED_CHARS) {
        continue;
      }
      files.push({ path: snapshot.relativePath, before, after });
    }
    if (files.length === 0) return;
    params.observer({ callId: params.callId, toolName: params.toolName, files });
  } catch {
    // Observation is best-effort.
  }
}
