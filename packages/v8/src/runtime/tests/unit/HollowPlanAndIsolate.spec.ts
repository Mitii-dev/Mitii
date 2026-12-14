import { describe, expect, it } from "vitest";

import { rejectHollowPlan } from "../../helpers/plan/RejectHollowPlan";
import {
  dropLeftoverCampaignFocus,
  isolateNewAsk,
} from "../../helpers/campaign/IsolateNewAsk";

describe("hollow plan and new-ask isolation", () => {
  it("rejects a hollow plan that still has open questions and no concrete targets", () => {
    const result = rejectHollowPlan({
      title: "Migrate layout",
      openQuestions: ["Where should cases live?"],
      phases: [
        {
          name: "Change",
          steps: [
            {
              intent: "Change the layout",
              actionSummary: "Implement migration",
              targetRefs: [],
            },
          ],
        },
      ],
    });
    expect(result.ok).toBe(false);
  });

  it("rejects a generic change plan with no concrete targets", () => {
    const result = rejectHollowPlan({
      title: "Complete unclear safely",
      phases: [
        {
          name: "Change",
          steps: [
            {
              intent: "Complete unclear safely within the stated scope.",
              actionSummary: "Complete unclear safely within the stated scope.",
              targetRefs: [],
            },
          ],
        },
      ],
    });
    expect(result.ok).toBe(false);
  });

  it("drops dirty leftover paths on a new ask", () => {
    const isolated = isolateNewAsk({
      turnKind: "new",
      message: "add a new test case",
      dirtyPaths: ["docs/CASE_LAYOUT.md"],
    });
    expect(isolated.dropDirtyPaths).toBe(true);
    expect(isolated.focusHints).not.toContain("docs/CASE_LAYOUT.md");
    const continued = isolateNewAsk({
      turnKind: "continue",
      message: "continue",
      dirtyPaths: ["docs/CASE_LAYOUT.md"],
    });
    expect(continued.dropDirtyPaths).toBe(false);
  });

  it("drops leftover focused campaign files unless the new ask names them", () => {
    expect(
      dropLeftoverCampaignFocus({
        drop: true,
        message: "add a new test case in frontend unique",
        leftoverPaths: ["docs/CASE_LAYOUT.md", "scripts/migrate-case-layout.mjs"],
        paths: [
          "docs/CASE_LAYOUT.md",
          "scripts/migrate-case-layout.mjs",
          "cases/frontend",
        ],
      }),
    ).toEqual(["cases/frontend"]);
    expect(
      dropLeftoverCampaignFocus({
        drop: true,
        message: "update docs/CASE_LAYOUT.md",
        leftoverPaths: ["docs/CASE_LAYOUT.md"],
        paths: ["docs/CASE_LAYOUT.md"],
      }),
    ).toEqual(["docs/CASE_LAYOUT.md"]);
  });
});
