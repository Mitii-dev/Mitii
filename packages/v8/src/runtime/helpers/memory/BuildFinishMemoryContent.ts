/**
 * Build a short durable memory draft from finish-time run facts (S11-MEM).
 * Never dumps transcripts or secrets — objective + paths only.
 */

import { buildEpisodeMemoryContent } from "./BuildEpisodeMemoryContent";

export function buildFinishMemoryContent(input: {
  route?: string;
  objective?: string;
  answerSummary?: string;
  changedPaths?: readonly string[];
  verifyStatus?: string;
  phaseId?: string;
  phaseStatus?: string;
  commands?: readonly string[];
}): string {
  return (
    buildEpisodeMemoryContent(input) ??
    "agent execute completed"
  );
}
