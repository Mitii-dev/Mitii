import type { DesktopFileChanges, DesktopFileChangeEntry } from './fileChanges.js';

/**
 * Keep campaign-wide file changes across approval resumes.
 * Later resumes add paths; they do not replace earlier campaign files.
 */
export function unionFileChanges(
  prior: DesktopFileChanges | undefined,
  next: DesktopFileChanges | undefined,
  runId: string,
): DesktopFileChanges | undefined {
  if (!prior && !next) return undefined;
  const files = new Map<string, DesktopFileChangeEntry>();
  for (const file of prior?.files ?? []) {
    files.set(file.path, file);
  }
  for (const file of next?.files ?? []) {
    files.set(file.path, file);
  }
  const merged = [...files.values()];
  if (merged.length === 0) return undefined;
  return {
    runId,
    files: merged,
    totalCount: merged.length,
    totalAdditions:
      (prior?.totalAdditions ?? 0) + (next?.totalAdditions ?? 0),
    totalDeletions:
      (prior?.totalDeletions ?? 0) + (next?.totalDeletions ?? 0),
  };
}
