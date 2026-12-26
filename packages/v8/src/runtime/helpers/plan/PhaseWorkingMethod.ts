import { DEFAULT_MAX_READ_MANY_FILES } from "../../../tool-runtime";
import type { PlanExecutionPack } from "./GetPhase";

/** Paths the active phase edits or must read, in step order, deduped. */
export function phaseWorkingFiles(pack: PlanExecutionPack): string[] {
  const seen = new Set<string>();
  for (const step of pack.phase.steps) {
    const write = step.write !== undefined ? step.write : step.targetRefs;
    for (const path of [...write, ...(step.mustRead ?? [])]) {
      const trimmed = path.trim();
      if (trimmed && !/[*?[\]{}]/.test(trimmed)) seen.add(trimmed);
    }
  }
  return [...seen].slice(0, DEFAULT_MAX_READ_MANY_FILES);
}

/**
 * How to carry out a phase in few model turns: one batched read of the
 * phase files, no plan re-read, and one check after the edits instead of
 * after every patch.
 */
export function phaseWorkingMethodLines(pack: PlanExecutionPack): string[] {
  const files = phaseWorkingFiles(pack);
  const lines = ["Working method:"];
  if (files.length > 0) {
    lines.push(
      `- First turn: read the existing files among ${files.join(", ")} in one read_many_files call. Put other independent reads and searches in the same turn.`,
    );
  } else {
    lines.push(
      "- Put independent reads and searches in one turn instead of one per turn.",
    );
  }
  lines.push(
    "- This pack already carries the plan; open the plan file only if something here is missing.",
    "- Make the phase's edits, then run its check once. Re-run only after fixing what the check reported. Prefer the declared verify command over throwaway probe scripts.",
  );
  return lines;
}
