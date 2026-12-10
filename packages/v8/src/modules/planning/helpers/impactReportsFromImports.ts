import type { DiscoveryFileRef, PlanningImpactReport } from "../contracts";
import { extractImportPaths } from "./extractImportPaths";

/**
 * Build hop-1 impact reports from imports when a repository graph is absent.
 */
export function impactReportsFromImports(
  filesRead: readonly DiscoveryFileRef[],
): PlanningImpactReport[] {
  const reports: PlanningImpactReport[] = [];
  for (const file of filesRead) {
    if (!file.excerpt) continue;
    const mustRead = extractImportPaths(file.path, file.excerpt).slice(0, 8);
    if (mustRead.length === 0) continue;
    reports.push({
      seedPath: file.path,
      mustRead,
      likelyModify: [],
      affected: [],
    });
    if (reports.length >= 12) break;
  }
  return reports;
}
