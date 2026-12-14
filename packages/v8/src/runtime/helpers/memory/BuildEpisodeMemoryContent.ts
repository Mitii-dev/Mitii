import { extractEpisode } from "../../../modules/memory";

/** Structured episode text for a successful phase or campaign finish. */

export function realChangedFiles(
  changedPaths: readonly string[] | undefined,
): string[] {
  return (changedPaths ?? [])
    .map((path) => path.replace(/\\/g, "/").trim())
    .filter((path) => path.length > 0 && !path.split("/").includes(".mitii"))
    .slice(0, 8);
}

export function buildEpisodeMemoryContent(input: {
  route?: string;
  objective?: string;
  answerSummary?: string;
  changedPaths?: readonly string[];
  verifyStatus?: string;
  phaseId?: string;
  phaseStatus?: string;
  commands?: readonly string[];
}): string | undefined {
  return extractEpisode({
    ...input,
    changedPaths: realChangedFiles(input.changedPaths),
  });
}
