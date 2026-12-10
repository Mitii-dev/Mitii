import { describe, expect, it } from "vitest";

import { runEnrichmentPlanning } from "./enrichmentPlanning";

describe("runEnrichmentPlanning (W6 / C2)", () => {
  it("does not call live dig/draft when planningDepth is set — runtime owns drafting", async () => {
    const reasonCodes: string[] = [];
    const shared = {
      runPlan: undefined,
      runPlanStrategy: undefined,
      executionSeed: undefined,
    };

    const result = await runEnrichmentPlanning({
      runtime: {
        deps: { planning: {} },
        emitEvidenceUpdated: () => undefined,
      } as never,
      runId: "run_w6",
      input: { schemaVersion: 1, runId: "run_w6" } as never,
      bus: {} as never,
      signal: new AbortController().signal,
      windowPolicy: {} as never,
      budget: {} as never,
      reasonCodes: reasonCodes as never,
      warnings: [],
      startedMs: Date.now(),
      shared: shared as never,
      taskListRef: { current: undefined } as never,
      runEvidence: { ledger: [], issues: [], planSteps: [] } as never,
      syncTaskListOnce: () => undefined,
      envelope: { mode: "plan", text: "plan a fix" } as never,
      candidateRelativePaths: [],
      skipPlanGate: false,
      finish: ((partial: { status: string }) => partial) as never,
      understanding: {} as never,
      decision: {
        planningDepth: "visible",
        reasonCodes: [],
      } as never,
      repositoryContext: undefined,
      contextPaths: [],
      selectedSkills: [],
    });

    expect(result.planText).toBeUndefined();
    expect(reasonCodes).toContain("plan_orchestration_runtime_owned");
    expect(reasonCodes).toContain("plan_skipped");
    expect(shared.runPlan).toBeUndefined();
  });

  it("still carries an approved plan without rediscovery", async () => {
    const reasonCodes: string[] = [];
    const plan = {
      schemaVersion: 1,
      objective: "Fix login",
      assumptions: [],
      openQuestions: [],
      contextReviewed: [],
      constraints: [],
      dimensions: {
        scope: "package",
        risk: "medium",
        clarity: "clear",
        complexity: "moderate",
        changeImpact: [],
      },
      phases: [
        {
          id: "p1",
          name: "Change",
          purpose: "Patch",
          steps: [
            {
              id: "s1",
              intent: "Patch Login.ts",
              targetRefs: ["src/Login.ts"],
              actionSummary: "Add null guard",
              expectedOutcome: "No crash",
              riskLevel: "medium",
            },
          ],
          dependencies: [],
          successCriteria: ["safe"],
        },
      ],
      risks: [],
      alternatives: [],
      verification: { checks: ["tests"], manualQa: [], commands: [] },
      approvalRequired: true,
      processHintsApplied: [],
    };
    const shared = {
      runPlan: undefined as unknown,
      runPlanStrategy: undefined as unknown,
      executionSeed: undefined as unknown,
    };

    const result = await runEnrichmentPlanning({
      runtime: {
        deps: { planning: {} },
        emitEvidenceUpdated: () => undefined,
      } as never,
      runId: "run_carry",
      input: { schemaVersion: 1, runId: "run_carry" } as never,
      bus: {} as never,
      signal: new AbortController().signal,
      windowPolicy: {} as never,
      budget: {} as never,
      reasonCodes: reasonCodes as never,
      warnings: [],
      startedMs: Date.now(),
      shared: shared as never,
      taskListRef: { current: undefined } as never,
      runEvidence: { ledger: [], issues: [], planSteps: [] } as never,
      syncTaskListOnce: () => undefined,
      envelope: { mode: "agent", text: "build it" } as never,
      candidateRelativePaths: [],
      approvedPlan: plan as never,
      skipPlanGate: true,
      planSource: "host_carry",
      finish: ((partial: { status: string }) => partial) as never,
      understanding: {} as never,
      decision: {
        planningDepth: "visible",
        reasonCodes: [],
      } as never,
      repositoryContext: undefined,
      contextPaths: [],
      selectedSkills: [],
    });

    expect(result.planText).toBeTruthy();
    expect(shared.runPlan).toBe(plan);
    expect(reasonCodes).toContain("plan_carried");
    expect(reasonCodes).not.toContain("plan_orchestration_runtime_owned");
  });
});
