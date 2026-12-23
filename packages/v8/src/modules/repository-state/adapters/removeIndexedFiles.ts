import type { CodeIndexWritePort } from "../helpers/code-indexing/types";
import type { TextIndexWritePort } from "../helpers/text-index/types";

export interface RemoveIndexedFilesInput {
  workspace: string;
  rootId: string;
  relativePaths: readonly string[];
  workspaceSnapshotId: string;
  changedAt: number;
}

export interface RemoveIndexedFilesResult {
  removedRelativePaths: string[];
  failedRelativePaths: string[];
}

export type RemoveIndexedFiles = (
  input: RemoveIndexedFilesInput,
) => Promise<RemoveIndexedFilesResult>;

/**
 * Drop named files from the code and text indexes (scoped refresh of deleted
 * paths). Text-document removal records a change, so embedding sync later
 * deletes their vectors too. Paths that were never indexed are a no-op.
 */
export function createRemoveIndexedFiles(ports: {
  codeWriter: Pick<CodeIndexWritePort, "removeFile">;
  textWriter: Pick<TextIndexWritePort, "removeDocument">;
}): RemoveIndexedFiles {
  return async (input) => {
    const removedRelativePaths: string[] = [];
    const failedRelativePaths: string[] = [];
    for (const relativePath of [...new Set(input.relativePaths)]) {
      const locator = {
        workspace: input.workspace,
        rootId: input.rootId,
        relativePath,
      };
      const [code, text] = await Promise.allSettled([
        ports.codeWriter.removeFile(
          locator,
          input.workspaceSnapshotId,
          input.changedAt,
        ),
        ports.textWriter.removeDocument(
          locator,
          input.workspaceSnapshotId,
          input.changedAt,
        ),
      ]);
      if (code.status === "fulfilled" && text.status === "fulfilled") {
        removedRelativePaths.push(relativePath);
      } else {
        failedRelativePaths.push(relativePath);
      }
    }
    return { removedRelativePaths, failedRelativePaths };
  };
}
