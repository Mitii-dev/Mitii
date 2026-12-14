/**
 * Flat path extraction from tool args for display / git / legacy settle callers.
 * Prefer extractMutationEvidenceFromToolArgs for settlement.
 */

import { mutationEvidencePaths } from "../../../modules/task-list";

import { extractMutationEvidenceFromToolArgs } from "./ExtractMutationEvidenceFromToolArgs";

export function extractChangedPathsFromToolArgs(
  args: unknown,
  toolId?: string,
): string[] {
  return mutationEvidencePaths(extractMutationEvidenceFromToolArgs(args, toolId));
}
