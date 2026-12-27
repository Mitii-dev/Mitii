import { describe, expect, it } from "vitest";

import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";
import { collectOpenTaskTitles } from "../../helpers/campaign/CollectOpenTaskTitles";
import {
  formatCampaignEnding,
  resolveCloseoutVerifyVerdict,
} from "../../helpers/campaign/FinishTaskCampaign";

const done = { status: "completed", complete: true } as const;

describe("campaign closeout", () => {
  it("says Verified only for a recorded pass", () => {
    expect(
      formatCampaignEnding({
        ...done,
        changedFiles: ["src/a.ts"],
        verifyNote: "Passed via `npm test`",
        verifyVerdict: resolveCloseoutVerifyVerdict({
          agentEvidence: { outcome: "passed", command: "npm test" },
        }),
      }),
    ).toBe("Changed src/a.ts. Verified: Passed via `npm test`.");
  });

  it("says Not verified when the check could not run in this environment", () => {
    expect(
      formatCampaignEnding({
        ...done,
        changedFiles: ["src/a.ts"],
        verifyNote: "Could not run `npm run desktop:test` here (environment)",
        verifyVerdict: resolveCloseoutVerifyVerdict({
          agentEvidence: { outcome: "could_not_run", command: "npm run desktop:test" },
          runnerStatus: "skipped",
        }),
      }),
    ).toBe(
      "Changed src/a.ts. Not verified: `npm run desktop:test` could not run here (environment).",
    );
  });

  it("says Verification failed when a check failed", () => {
    const ending = formatCampaignEnding({
      ...done,
      changedFiles: ["src/a.ts"],
      verifyNote: "Failed via `npm test`",
      verifyVerdict: resolveCloseoutVerifyVerdict({
        agentEvidence: { outcome: "failed", command: "npm test" },
      }),
    });
    expect(ending).toBe("Changed src/a.ts. Verification failed: `npm test`.");
    expect(ending).not.toContain("Verified:");
  });

  it("does not say Verified when the runner asked for repair over a declared pass", () => {
    const ending = formatCampaignEnding({
      ...done,
      changedFiles: ["src/a.ts"],
      verifyNote: "Passed via `npm test`",
      verifyVerdict: resolveCloseoutVerifyVerdict({
        agentEvidence: { outcome: "passed", command: "npm test" },
        runnerStatus: "repair_requested",
      }),
    });
    expect(ending).toBe("Changed src/a.ts. Verification failed.");
    expect(ending).not.toContain("Verified:");
  });

  it("follows the bridge's declared-command outcome over ad-hoc evidence", () => {
    expect(
      resolveCloseoutVerifyVerdict({
        agentEvidence: { outcome: "passed", command: "npm run build" },
        agentOutcome: "not_run",
        runnerStatus: "skipped",
      }),
    ).toEqual({ outcome: "unverified" });
    expect(
      resolveCloseoutVerifyVerdict({
        agentEvidence: { outcome: "passed", command: "npm run build" },
        agentOutcome: "none",
        runnerStatus: "skipped",
      }),
    ).toEqual({ outcome: "unverified" });
  });

  it("does not claim verification when nothing was proven", () => {
    const ending = formatCampaignEnding({
      ...done,
      changedFiles: ["src/a.ts"],
      verifyNote: "Not required this turn",
      verifyVerdict: resolveCloseoutVerifyVerdict({ runnerStatus: "skipped" }),
    });
    expect(ending).toBe("Changed src/a.ts. Not verified this run.");
  });

  it("names how many changed files are past the visible list", () => {
    const files = Array.from({ length: 12 }, (_, index) => `src/f${index + 1}.ts`);
    const ending = formatCampaignEnding({
      ...done,
      changedFiles: files,
      verifyVerdict: { outcome: "passed", command: "npm test" },
    });
    expect(ending).toContain("src/f8.ts and 4 more.");
    expect(ending).not.toContain("src/f9.ts");
  });

  it("lists blocked rows with their blocker among open titles", () => {
    expect(
      collectOpenTaskTitles({
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "plan",
        purpose: "execution",
        items: [
          { id: "t1", title: "Write login", status: "done" },
          { id: "t2", title: "Run desktop suite", status: "blocked", detail: "Chrome would not start" },
          { id: "t3", title: "Write docs", status: "pending" },
          { id: "t4", title: "Tag specs", status: "blocked" },
        ],
      }),
    ).toEqual([
      "Run desktop suite (blocked: Chrome would not start)",
      "Write docs",
      "Tag specs (blocked)",
    ]);
  });
});
