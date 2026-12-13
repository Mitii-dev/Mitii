import { extractUserFacts } from "../../../modules/memory";
import type { RuntimeMemoryCommitPort } from "../../ports/RuntimeMemoryCommitPort";

/**
 * Persist explicit user-taught facts immediately.
 * Pending approval stays for noisy observations.
 */
export async function commitUserTaughtMemory(params: {
  message: string;
  commitPort?: RuntimeMemoryCommitPort;
  workspaceId?: string;
  projectId?: string;
}): Promise<{ committed: number; reasonCodes: string[] }> {
  if (!params.commitPort) {
    return { committed: 0, reasonCodes: ["memory_user_taught_skipped"] };
  }
  const facts = extractUserFacts(params.message);
  if (facts.length === 0) {
    return { committed: 0, reasonCodes: ["memory_user_taught_none"] };
  }

  let committed = 0;
  const reasonCodes: string[] = [];
  for (const fact of facts) {
    const result = await params.commitPort.commit({
      content: fact.content,
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      tags: fact.tags,
      title: fact.content.slice(0, 80),
      type: fact.type,
      pinned: fact.pinned,
      claimKey: fact.claimKey,
      source: "user",
      privacy: "shareable",
    });
    reasonCodes.push(...result.reasonCodes);
    if (result.ok) {
      committed += 1;
    }
  }
  return { committed, reasonCodes };
}
