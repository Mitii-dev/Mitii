import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";

function planMemoryBody(fact: string): string {
  return fact
    .replace(/^\[[^\]]+\]\s*/, "")
    .replace(/^\[needs_revalidation\]\s*/, "")
    .trim();
}

function isTypedPlanFact(fact: string): boolean {
  const body = planMemoryBody(fact);
  if (/\bdeclares script\b/i.test(body)) return false;
  if (/^route=/.test(body) || /^outcome:/.test(body)) return false;
  if (body.startsWith("plan:") || body.startsWith("plan_evidence:")) return true;
  return (
    /^\[(architecture|procedural|semantic|repository|preference)\]/i.test(
      fact.trim(),
    ) && /\bplan\b/i.test(body)
  );
}

/**
 * Recall typed plan facts previously written to memory.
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
      route: "plan",
    });
    return result.facts
      .filter(isTypedPlanFact)
      .map((fact) => fact.trim().slice(0, 500))
      .filter((fact) => fact.length > 0)
      .slice(0, 12);
  } catch {
    return [];
  }
}
