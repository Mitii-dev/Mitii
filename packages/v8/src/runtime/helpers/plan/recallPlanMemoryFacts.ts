import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";

/**
 * Recall plan evidence previously written to memory.
 */
export async function recallPlanMemoryFacts(
  deps: RuntimeDependencies | undefined,
  query: string,
  focusPaths: readonly string[],
): Promise<string[]> {
  if (!deps?.enrich?.memory) return [];
  try {
    const result = await deps.enrich.memory.retrieve({
      query: query.trim() || "plan evidence",
      focusPaths,
      maxItems: 48,
    });
    return result.facts
      .filter((fact) => fact.startsWith("plan_evidence:"))
      .slice(0, 12);
  } catch {
    return [];
  }
}
