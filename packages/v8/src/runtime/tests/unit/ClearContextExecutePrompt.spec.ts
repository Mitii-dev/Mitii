import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import { applyClearContextOnBuild } from "../../helpers/plan-build/ApplyClearContextOnBuild";
import {
  getPhase,
  serializePlanExecutionPack,
} from "../../helpers/campaign";
import { mapSketchToPromptConstructionInput } from "../../helpers/store";
import { planRouteBody } from "../../helpers/routes";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";

function samplePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Relocate cases package",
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
        purpose: "Move ownership",
        steps: [
          {
            id: "s1",
            intent: "Move entry",
            targetRefs: ["packages/cases/src/index.ts"],
            actionSummary: "Relocate entrypoint",
            expectedOutcome: "Entrypoint resolves",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: ["moved"],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: ["tests"], manualQa: [], commands: [] },
    approvalRequired: true,
    processHintsApplied: [],
  };
}

function executeDecision(): RuntimeDecisionSketch {
  return {
    plateId: "agent_execute",
    route: "execute",
    grantProfile: "agent_execute",
    planningDepth: "none",
    planGate: "none",
    runDisposition: "continue",
    routeBody: {
      ...planRouteBody(),
      turnLoop: true,
      verify: true,
    },
    pathScopes: ["packages/cases"],
    toolGrant: {
      maximumWorkspaceEffect: "write",
      allowedTools: ["apply_patch", "read_file"],
      allowedEffects: ["workspace_write", "workspace_read"],
      pathScopes: ["packages/cases"],
      approvalMode: "when_required",
      limits: {
        maxToolCalls: 32,
        maxWallTimeMs: 60_000,
        maxOutputBytes: 512_000,
      },
    },
    verification: {
      required: false,
      minimumEvidence: ["diagnostics"],
      checks: ["diagnostics"],
      allowUnavailable: true,
      onFailure: "report",
    },
    repositoryContextRequired: true,
    rationale: "clear-context execute",
    reasonCodes: ["runtime_decide_plate"],
  };
}

describe("clear-context Build execute prompt (W11 / C1)", () => {
  it("execute pack after clear-context has no dig tool dumps", () => {
    const plan = samplePlan();
    const digNoise = {
      planArtifact: plan,
      discoveryBrief: {
        objective: "dig",
        filesRead: [{ path: "x", reason: "discovery_tool_read" }],
      },
      toolJournal: [
        {
          toolId: "read_file",
          args: { path: "src/secret-dig-path.ts" },
          output: "HUGE_DIG_TRANSCRIPT discovery_tool_read blob",
        },
      ],
      turnLoop: {
        messages: [
          {
            role: "tool",
            content: "discovery_tool_read body with long dump",
          },
        ],
      },
      campaignState: {
        schemaVersion: 1,
        objective: plan.objective,
        activePhaseId: "p1",
        activePhaseName: "Change",
        completedPhaseIds: [],
        deskOpen: true,
      },
    };

    const cleared = applyClearContextOnBuild({ slices: digNoise });
    expect(cleared.reasonCodes).toContain("plan_build_clear_context");
    expect(cleared.slices.toolJournal).toBeUndefined();
    expect(cleared.slices.discoveryBrief).toBeUndefined();
    expect(cleared.slices.turnLoop).toBeUndefined();
    expect(cleared.slices.planArtifact).toBeTruthy();

    const pack = getPhase({
      plan: cleared.slices.planArtifact as PlanArtifact,
      campaign: cleared.slices.campaignState as never,
      n: "active",
    });
    expect(pack).toBeTruthy();
    const packText = serializePlanExecutionPack(pack!);
    expect(packText).not.toMatch(/discovery_tool_read/);
    expect(packText).not.toMatch(/HUGE_DIG_TRANSCRIPT/);
    expect(packText).not.toMatch(/secret-dig-path/);
    expect(packText).toContain("packages/cases/src/index.ts");

    const pcInput = mapSketchToPromptConstructionInput({
      message: "Build the approved plan",
      decision: executeDecision(),
      planArtifact: cleared.slices.planArtifact as PlanArtifact,
      campaignState: cleared.slices.campaignState as never,
      taskList: {
        schemaVersion: 1,
        source: "plan",
        purpose: "execution",
        items: [
          {
            id: "s1",
            title: "Move entry",
            status: "active",
            actionSummary: "Relocate entrypoint",
            doneWhen: "Entrypoint resolves",
            write: ["packages/cases/src/index.ts"],
          },
        ],
      },
      // No dig contextBundle / priorMessages — clear-context Build contract.
    });
    const planText = pcInput.planText ?? "";
    expect(planText).not.toMatch(/discovery_tool_read/);
    expect(planText).not.toMatch(/HUGE_DIG_TRANSCRIPT/);
    expect(planText.length).toBeGreaterThan(0);
    expect(planText).toContain("Execute pack");
    expect(planText).toContain(
      "Build authorizes implementation of the approved plan.",
    );
    expect(pcInput.userMessage).toContain("Implement the approved plan.");
    expect(pcInput.userMessage).toContain("Build the approved plan");
    expect(planText).toContain("Active task: Move entry");
    expect(planText).toContain("Relocate entrypoint");
    expect(planText).not.toContain("<task_list");
  });
});
