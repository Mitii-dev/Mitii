import { describe, expect, it } from "vitest";

import { composeRunSummaryWithLlm } from "../../helpers/ComposeRunSummaryWithLlm";

describe("composeRunSummaryWithLlm", () => {
  it("skips when no model port is provided", async () => {
    const result = await composeRunSummaryWithLlm({
      raw: {
        schemaVersion: 1,
        userGoal: "Improve the pinned case",
        mode: "agent",
        changedFiles: [],
        toolSummaries: [],
        openTitles: [],
      },
    });
    expect(result).toEqual({
      schemaVersion: 1,
      kind: "skipped",
      reasonCodes: ["run_summary_model_unavailable"],
    });
  });

  it("parses a valid LLM summary", async () => {
    const result = await composeRunSummaryWithLlm({
      raw: {
        schemaVersion: 1,
        userGoal: "Fix api.test.js cwd restore",
        mode: "agent",
        route: "execute",
        maximumWorkspaceEffect: "write",
        changedFiles: [
          "cases/js/atomic/backend/articles-json-crud/tests/api.test.js",
        ],
        toolSummaries: [
          {
            toolId: "run_tests",
            status: "succeeded",
            summary: "3 passed",
            exitCode: 0,
          },
        ],
        verify: {
          outcome: "passed",
          command: "node --test api.test.js",
          passed: 3,
          failed: 0,
          total: 3,
        },
        openTitles: [],
      },
      model: {
        complete: async () =>
          JSON.stringify({
            kind: "summary",
            headline: "Cwd restore fixed and verified",
            whatChanged: ["Restored process.cwd() after tmpdir in api.test.js"],
            verified: {
              status: "passed",
              command: "node --test api.test.js",
              passed: 3,
              failed: 0,
              total: 3,
            },
            leftOpen: [],
            blockers: [],
            reasonCodes: ["run_summary_llm"],
          }),
      },
    });
    expect(result.kind).toBe("summary");
    if (result.kind === "summary") {
      expect(result.verified.passed).toBe(3);
      expect(result.verified.total).toBe(3);
      expect(result.headline).toMatch(/verified/i);
    }
  });
});
