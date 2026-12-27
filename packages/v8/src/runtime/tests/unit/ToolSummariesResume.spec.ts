import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import type { TurnLoopSketch } from "../../flow/steps/10-TurnLoop";
import { StoreManager } from "../../helpers/store";
import { scoreFinishVerifyEvidence } from "../../helpers/task/ScoreFinishVerifyEvidence";
import type { ToolInvocationRecord } from "../../helpers/tool-journal";
import {
  TOOL_SUMMARIES_SLICE,
  persistToolJournal,
  restoreToolSummaries,
  settleApprovedToolSummary,
} from "../../helpers/turn/ToolSummariesStore";
import { buildRuntimeUsageSketch } from "../../helpers/usage/BuildRuntimeUsageSketch";

type Summary = NonNullable<TurnLoopSketch["toolSummaries"]>[number];

const DECLARED = ["npm", "run", "test:profile", "--", "smoke", "desktop"];

function record(invocationId: string, toolId = "run_command"): ToolInvocationRecord {
  return {
    invocationId,
    toolId,
    idempotencyKey: `${toolId}::${invocationId}`,
    status: "succeeded",
    inputHash: `${toolId}::${invocationId}`,
    effectClass: "read",
    startedAt: "2026-12-27T06:44:32.000Z",
  };
}

function commandSummary(invocationId: string, exitCode: number): Summary {
  return {
    invocationId,
    summary: `argv="${DECLARED.join(" ")}"`,
    outputPreview: JSON.stringify({ exitCode, argv: DECLARED }),
    exitCode,
  };
}

function plan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Run profiles",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "low",
      clarity: "clear",
      complexity: "simple",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps: [
          {
            id: "phase-verify-draft-1",
            intent: "Verify smoke profile run",
            targetRefs: ["scripts/runProfile.ts"],
            write: [],
            actionSummary: "Run the smoke profile on desktop.",
            expectedOutcome: "Command exits 0.",
            verification: DECLARED.join(" "),
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  } as PlanArtifact;
}

/** One turn loop: restore, run its calls, persist (what 10-TurnLoopWithPorts does). */
function turnLoop(
  store: StoreManager,
  calls: Array<{ row: ToolInvocationRecord; summary: Summary }>,
  options: { restore: boolean } = { restore: true },
) {
  const journal = [
    ...(store.getSlice<ToolInvocationRecord[]>("toolJournal") ?? []),
    ...calls.map((call) => call.row),
  ];
  const summaries = options.restore ? restoreToolSummaries(store) : [];
  summaries.push(...calls.map((call) => call.summary));
  persistToolJournal(store, journal, summaries);
  return { journal, toolSummaries: summaries } as unknown as TurnLoopSketch;
}

function declaredOutcome(sketch: TurnLoopSketch): string | undefined {
  const usage = buildRuntimeUsageSketch({ ...sketch, reasonCodes: [] } as TurnLoopSketch);
  const score = scoreFinishVerifyEvidence({ journal: usage.toolInvocations, plan: plan() });
  return score.checks?.[0]?.outcome;
}

describe("tool summaries across approval resumes", () => {
  it("round-trips summaries and drops rows with no journal entry", () => {
    const store = StoreManager.create("summaries-roundtrip");
    persistToolJournal(store, [record("inv-1")], [
      commandSummary("inv-1", 0),
      commandSummary("inv-orphan", 0),
    ]);
    const restored = restoreToolSummaries(store);
    expect(restored.map((row) => row.invocationId)).toEqual(["inv-1"]);
    restored[0]!.exitCode = 9;
    expect(restoreToolSummaries(store)[0]?.exitCode).toBe(0);
  });

  it("keeps a failed declared run from before the pause: wrong_exit, not not_run", () => {
    const store = StoreManager.create("summaries-resume-fail");
    turnLoop(store, [{ row: record("inv-1"), summary: commandSummary("inv-1", 1) }]);
    const resumed = turnLoop(store, [
      { row: record("inv-2", "read_git_status"), summary: { invocationId: "inv-2" } },
    ]);
    expect(declaredOutcome(resumed)).toBe("wrong_exit");
  });

  it("keeps a passing declared run from before the pause: met", () => {
    const store = StoreManager.create("summaries-resume-pass");
    turnLoop(store, [{ row: record("inv-1"), summary: commandSummary("inv-1", 0) }]);
    const resumed = turnLoop(store, []);
    expect(declaredOutcome(resumed)).toBe("met");
  });

  it("regression: without restore the same history reads not_run", () => {
    const store = StoreManager.create("summaries-resume-old");
    turnLoop(store, [{ row: record("inv-1"), summary: commandSummary("inv-1", 1) }]);
    const resumed = turnLoop(store, [], { restore: false });
    expect(declaredOutcome(resumed)).toBe("not_run");
  });

  it("records a call approved on resume in the journal and summaries", () => {
    const slices: Record<string, unknown> = {
      toolJournal: [record("inv-1")],
      [TOOL_SUMMARIES_SLICE]: [commandSummary("inv-1", 0)],
    };
    settleApprovedToolSummary(slices, {
      invocationId: "inv-7",
      toolId: "run_command",
      ok: true,
      summary: `argv="${DECLARED.join(" ")}"`,
      output: { argv: DECLARED, exitCode: 1, stderr: "APPIUM_HOST is missing" },
      outputPreview: JSON.stringify({ exitCode: 1, argv: DECLARED }),
    });
    const journal = slices.toolJournal as ToolInvocationRecord[];
    expect(journal.map((row) => row.invocationId)).toEqual(["inv-1", "inv-7"]);
    expect(journal[1]?.idempotencyKey).toContain("::approved::");
    const rows = slices[TOOL_SUMMARIES_SLICE] as Summary[];
    expect(rows.find((row) => row.invocationId === "inv-7")).toMatchObject({
      exitCode: 1,
    });
  });
});
