import { describe, expect, it } from "vitest";
import {
  assessDiscoveryProgress,
  refineAssessmentAgainstEvidence,
} from "../../../helpers/plan-discovery";

describe("assessDiscoveryProgress", () => {
  it("drops covered path gaps and can mark ready when dig evidence is solid", () => {
    const refined = refineAssessmentAgainstEvidence(
      {
        progressPct: 65,
        readyToDraft: false,
        gaps: [
          "cases/",
          "starters/",
          "catalog/",
          "scripts/",
          "cases/ actual case folders and metadata (legacy layout examples)",
          "catalog/ generated catalog and its generation script",
          "scripts/ directory (build/migration scripts)",
          "packages/runner/src remaining loader/discovery entry points",
        ],
      },
      {
        filesRead: [
          { path: "cases/README.md" },
          { path: "cases/js/atomic/frontend/todo-crud-react/task.yaml" },
          { path: "starters/README.md" },
          { path: "catalog/catalog.json" },
          { path: "scripts/generate-react-frontend-cases.mjs" },
          { path: "packages/runner/src/loader.js" },
          { path: "packages/runner/src/paths.js" },
          { path: "docs/AUTHORING.md" },
        ],
        searchHits: [{ path: "cases/**/task.yaml" }],
      },
    );
    expect(refined.gaps).toEqual([]);
    expect(refined.readyToDraft).toBe(true);
    expect(refined.progressPct).toBeGreaterThanOrEqual(75);
  });

  it("falls back to heuristic when the model returns empty content", async () => {
    const llm = {
      capabilities: {},
      async *complete() {
        // Reasoning-only / truncated response — no content_delta JSON.
        yield { type: "completed" as const, finishReason: "length" as const };
      },
    };

    const result = await assessDiscoveryProgress({
      llm: llm as never,
      objective: "migrate mitii-bench case layout",
      filesRead: [
        { path: "packages/runner/src/loader.js" },
        { path: "packages/runner/src/catalog.js" },
        { path: "docs/AUTHORING.md" },
        { path: "packages/schema/src/task.js" },
      ],
      searchHits: [{ path: "cases/**/task.yaml" }],
      afterHardCap: true,
    });

    expect(result.reasonCodes).toContain("discovery_progress_assess_empty");
    expect(result.reasonCodes).toContain("discovery_progress_assess_heuristic");
    expect(result.progressPct).toBeGreaterThan(0);
    expect(result.readyToDraft).toBe(false);
    expect(result.gaps.length).toBeGreaterThan(0);
  });
});
