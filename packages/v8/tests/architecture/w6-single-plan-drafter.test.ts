import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { engineRoot } from "./support/v8Sources";

/**
 * W6 / C2 — executeStart enrichment must not wire live dig/draft.
 * Runtime steps 7–8 own PlanArtifact for production hosts.
 */
describe("W6 single plan drafter", () => {
  it("enrichmentPlanning does not import or call runLiveEnrichmentPlanning", () => {
    const path = join(engineRoot, "v8-engine/pipeline/enrichmentPlanning.ts");
    const source = readFileSync(path, "utf8");
    expect(source).not.toMatch(
      /from\s+['"]\.\/enrichmentPlanningDiscover['"]/,
    );
    expect(source).not.toMatch(/runLiveEnrichmentPlanning\s*\(/);
    expect(source).toContain("plan_orchestration_runtime_owned");
  });
});
