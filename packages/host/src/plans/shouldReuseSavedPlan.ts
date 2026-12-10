import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Reuse a saved plan file only when the new objective continues that plan.
 * A different objective mints a new file so the previous plan stays intact.
 */
export function shouldReuseSavedPlan(params: {
  workspaceRoot: string;
  existingMarkdownRelativePath: string;
  nextObjective: string;
}): boolean {
  const relative = params.existingMarkdownRelativePath.replace(/\\/g, "/");
  const jsonRelative = relative.replace(/\.md$/i, ".json");
  const absolute = join(params.workspaceRoot, ...jsonRelative.split("/"));
  if (!existsSync(absolute)) return true;
  try {
    const parsed = JSON.parse(readFileSync(absolute, "utf8")) as {
      plan?: { objective?: unknown };
    };
    const previous =
      typeof parsed.plan?.objective === "string" ? parsed.plan.objective : "";
    if (!previous.trim()) return true;
    return objectivesContinue(previous, params.nextObjective);
  } catch {
    return true;
  }
}

function objectivesContinue(previous: string, next: string): boolean {
  const left = normalizeObjective(previous);
  const right = normalizeObjective(next);
  if (!left || !right) return true;
  if (left === right) return true;
  if (left.includes(right) || right.includes(left)) return true;
  const leftTokens = new Set(left.split(" ").filter((token) => token.length > 3));
  const rightTokens = right.split(" ").filter((token) => token.length > 3);
  if (leftTokens.size === 0 || rightTokens.length === 0) return false;
  const overlap = rightTokens.filter((token) => leftTokens.has(token)).length;
  return overlap / Math.max(leftTokens.size, rightTokens.length) >= 0.5;
}

function normalizeObjective(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
