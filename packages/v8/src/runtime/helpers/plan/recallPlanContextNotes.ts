import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";

/**
 * Recall bounded repository-context text for planning.
 */
export async function recallPlanContextNotes(
  deps: RuntimeDependencies | undefined,
  focusPaths: readonly string[],
): Promise<string[]> {
  if (!deps?.enrich?.repo || focusPaths.length === 0) return [];
  try {
    const result = await deps.enrich.repo.retrieve({
      focusPaths: [...focusPaths].slice(0, 12),
      maxItems: 8,
    });
    return result.slices
      .map((slice) => slice.trim().slice(0, 500))
      .filter(Boolean)
      .slice(0, 8);
  } catch {
    return [];
  }
}
