import { describe, expect, it } from "vitest";

import { maybeSuspendAfterPlanScope } from "./enrichmentPlanAfterScope";

describe("maybeSuspendAfterPlanScope (W11 / C3 / D1)", () => {
  it("suspends plan mode for host Build instead of silent COMPLETE", async () => {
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

    const outcome = await maybeSuspendAfterPlanScope({
      runtime: {
        deps: {},
        isoNow: () => new Date().toISOString(),
        emit: () => undefined,
        safeUnpin: async () => undefined,
      } as never,
      runId: "run_w11",
      input: { schemaVersion: 1, runId: "run_w11" } as never,
      bus: {} as never,
      budget: { snapshot: () => ({}) } as never,
      reasonCodes: reasonCodes as never,
      warnings: [],
      startedMs: Date.now(),
      shared: {
        requestId: "req",
        pinnedState: undefined,
        nextPlanPhaseOffer: undefined,
      } as never,
      taskListRef: { current: undefined } as never,
      envelope: { mode: "plan", text: "plan a fix" } as never,
      decision: {
        route: "plan",
        planningDepth: "visible",
        planGate: "none",
      } as never,
      plan: plan as never,
      planStrategy: undefined,
      clarifyDraft: undefined,
      skipPlanGate: false,
      finish: ((partial: Record<string, unknown>) => partial) as never,
    });

    expect(outcome?.kind).toBe("terminal");
    expect(outcome && "result" in outcome ? outcome.result.status : undefined).toBe(
      "suspended",
    );
    expect(reasonCodes).toContain("plan_approval_suspended");
    expect(reasonCodes).not.toContain("plan_mode_completed");
  });
});
