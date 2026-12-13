import {
  buildPlanMemoryFacts,
  type DiscoveryBrief,
  type PlanArtifact,
} from "../../../modules/planning";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import { hashFocusFiles } from "../memory/HashFocusFiles";

/**
 * Persist grounded plan facts so later plans can recall them.
 */
export async function commitPlanMemoryFacts(params: {
  deps: RuntimeDependencies | undefined;
  plan: PlanArtifact;
  brief: DiscoveryBrief | undefined;
  workspaceId?: string;
  workspaceRoot?: string;
  runId?: string;
}): Promise<number> {
  const commit = params.deps?.memoryCommit;
  if (!commit) return 0;
  const facts = buildPlanMemoryFacts(params.plan, params.brief);
  let written = 0;
  for (const fact of facts) {
    try {
      const fileHashes = fact.tags.includes("repository_note")
        ? await hashFocusFiles(params.workspaceRoot, fact.files)
        : undefined;
      const result = await commit.commit({
        content: fact.content,
        title: fact.title,
        files: fact.files,
        tags: fact.tags,
        workspaceId: params.workspaceId,
        runId: params.runId,
        ...(fact.type ? { type: fact.type } : {}),
        ...(fact.claimKey ? { claimKey: fact.claimKey } : {}),
        ...(fileHashes ? { applicability: { fileHashes } } : {}),
      });
      if (result.ok) written += 1;
    } catch {
      // Memory fill must not fail the plan.
    }
  }
  return written;
}
