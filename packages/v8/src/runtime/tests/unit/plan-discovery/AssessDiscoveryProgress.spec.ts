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

  it("reports an unscored assessment (no invented percent or gaps) when the model returns empty content", async () => {
    const llm = {
      capabilities: {},
      async *complete() {
        // Reasoning-only / truncated response — no content_delta JSON.
        yield { type: "completed" as const, finishReason: "length" as const };
      },
    };

    const result = await assessDiscoveryProgress({
      llm: llm as never,
      objective: "migrate the layout",
      filesRead: [
        { path: "lib/loader.js" },
        { path: "lib/catalog.js" },
        { path: "docs/AUTHORING.md" },
      ],
      searchHits: [{ path: "items/**/task.yaml" }],
      afterHardCap: true,
    });

    expect(result.reasonCodes).toContain("discovery_progress_assess_empty");
    expect(result.reasonCodes).toContain("discovery_progress_unscored");
    expect(result.scored).toBe(false);
    expect(result.readyToDraft).toBe(false);
    expect(result.gaps).toEqual([]);
  });

  it("covers bare-root gaps from the observed evidence, not from a fixed directory list", () => {
    const refined = refineAssessmentAgainstEvidence(
      {
        progressPct: 60,
        readyToDraft: false,
        gaps: ["widgets/", "services/billing"],
      },
      {
        filesRead: [
          { path: "widgets/a.ts" },
          { path: "widgets/b.ts" },
          { path: "services/billing/index.ts" },
        ],
        searchHits: [],
      },
    );
    expect(refined.gaps).toEqual([]);
  });
});
