/** Structured episode text. Transcripts and host state paths stay out. */
export function extractEpisode(input: {
  route?: string;
  objective?: string;
  answerSummary?: string;
  changedPaths?: readonly string[];
  verifyStatus?: string;
  phaseId?: string;
  phaseStatus?: string;
  commands?: readonly string[];
}): string | undefined {
  if (input.phaseStatus === "blocked" || input.phaseStatus === "paused") {
    return undefined;
  }
  const files = (input.changedPaths ?? [])
    .map((path) => path.replace(/\\/g, "/").trim())
    .filter((path) => path.length > 0 && !path.split("/").includes(".mitii"))
    .slice(0, 8);
  const parts = ["episode"];
  if (input.route) parts.push(`route=${input.route}`);
  if (input.phaseId) parts.push(`phase=${input.phaseId}`);
  if (input.objective?.trim()) {
    parts.push(`objective: ${input.objective.trim().slice(0, 200)}`);
  }
  if (input.answerSummary?.trim()) {
    parts.push(`outcome: ${input.answerSummary.trim().slice(0, 240)}`);
  }
  if (files.length > 0) {
    parts.push(`files: ${files.join(", ")}`);
  }
  const commands = (input.commands ?? [])
    .map((command) => command.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (commands.length > 0) {
    parts.push(`commands: ${commands.join("; ")}`);
  }
  if (input.verifyStatus) {
    parts.push(`verify=${input.verifyStatus}`);
  }
  return parts.join(" | ");
}
