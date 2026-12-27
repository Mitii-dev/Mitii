import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../index";
import { detailPlanPhase } from "../../../adapters/llm/detailPlanPhase";
import { fakeLlm } from "../../planningHarness";

function outlinePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add config-driven run profiles",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "low",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-1",
        name: "Profile Config",
        purpose: "Phase 1: Profile Config",
        steps: [
          {
            id: "phase-1-draft-1",
            intent: "Outline — Phase 1 — Profile Config",
            actionSummary:
              "Apply outline work in test/shared/config/runProfiles.ts, package.json",
            targetRefs: [
              "test/shared/config/runProfiles.ts",
              "package.json",
            ],
            expectedOutcome: "Phase files updated",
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
    approvalRequired: true,
    processHintsApplied: [],
  };
}

describe("detailPlanPhase", () => {
  it("keeps outline write files that a detailed step omitted", async () => {
    const llm = fakeLlm([
      {
        content: JSON.stringify({
          steps: [
            {
              intent: "Create the run profile registry",
              actionSummary: "Add runProfiles.ts",
              targetRefs: ["test/shared/config/runProfiles.ts"],
              expectedOutcome: "Profiles are registered",
            },
            {
              intent: "Expose the profile CLI",
              actionSummary: "Add the profile scripts",
              targetRefs: [],
              expectedOutcome: "CLI can select a profile",
            },
          ],
        }),
        finishReason: "stop",
      },
    ]);

    const detailed = await detailPlanPhase({
      plan: outlinePlan(),
      phaseId: "phase-1",
      llm,
    });

    expect(detailed.phases[0]?.steps.map((step) => step.id)).toEqual([
      "phase-1_detail_1",
      "phase-1_detail_2",
    ]);
    expect(detailed.phases[0]?.steps[1]?.targetRefs).toContain("package.json");
  });

  it("strips in-file locators from detailed step paths", async () => {
    const llm = fakeLlm([
      {
        content: JSON.stringify({
          steps: [
            {
              intent: "Add the profile scripts",
              actionSummary: "Edit scripts",
              targetRefs: ["package.json#scripts", "test/shared/config/runProfiles.ts:12"],
              expectedOutcome: "Scripts exist",
            },
          ],
        }),
        finishReason: "stop",
      },
    ]);
    const detailed = await detailPlanPhase({ plan: outlinePlan(), phaseId: "phase-1", llm });
    expect(detailed.phases[0]?.steps[0]?.targetRefs).toEqual([
      "package.json",
      "test/shared/config/runProfiles.ts",
    ]);
  });

  it("gives the Verify detail call only declared commands that exit", async () => {
    const base = outlinePlan();
    const plan: PlanArtifact = {
      ...base,
      phases: [
        {
          id: "phase-verify",
          name: "Verify",
          purpose: "Prove the change",
          steps: [
            {
              id: "phase-verify-draft-1",
              intent: "Outline — Verify",
              actionSummary: "Verify with npm run profile:list",
              targetRefs: ["package.json"],
              expectedOutcome: "Verification passes",
              riskLevel: "low",
            },
          ],
          dependencies: [],
          successCriteria: [],
        },
      ],
      verification: {
        checks: [],
        manualQa: [],
        commands: ["npm run profile:list", "pnpm allure:open", "pnpm dev"],
      },
    };
    const prompts: string[] = [];
    const inner = fakeLlm([
      {
        content: JSON.stringify({
          steps: [
            {
              intent: "List profiles",
              actionSummary: "Run `npm run profile:list`",
              targetRefs: ["package.json"],
              expectedOutcome: "All profiles listed",
            },
          ],
        }),
        finishReason: "stop",
      },
    ]);
    const llm = {
      ...inner,
      async *complete(request: { messages: Array<{ role: string; content: string }> }) {
        prompts.push(request.messages.find((m) => m.role === "user")?.content ?? "");
        yield* inner.complete(request as never);
      },
    };
    await detailPlanPhase({ plan, phaseId: "phase-verify", llm: llm as never });
    const sent = JSON.parse(prompts[0]!) as { verificationCommands?: string[] };
    expect(sent.verificationCommands).toEqual(["npm run profile:list"]);
  });

  const detailJson = JSON.stringify({
    steps: [
      {
        intent: "Create the run profile registry",
        actionSummary: "Add runProfiles.ts",
        targetRefs: ["test/shared/config/runProfiles.ts", "package.json"],
        expectedOutcome: "Profiles are registered",
      },
    ],
  });

  it("asks for reasoning off on the phase detail call", async () => {
    const requests: Array<{ reasoning?: unknown }> = [];
    const inner = fakeLlm([{ content: detailJson, finishReason: "stop" }]);
    const llm = {
      ...inner,
      async *complete(request: { reasoning?: unknown }) {
        requests.push(request);
        yield* inner.complete(request as never);
      },
    };
    await detailPlanPhase({ plan: outlinePlan(), phaseId: "phase-1", llm: llm as never });
    expect(requests[0]?.reasoning).toEqual({
      enabled: false,
      effort: "none",
      includeInResponse: false,
    });
  });

  it("regression: ignores reasoning-only answers and retries once", async () => {
    const llm = fakeLlm([
      { content: "", reasoning: detailJson, finishReason: "stop" },
      { content: detailJson, finishReason: "stop" },
    ]);
    const detailed = await detailPlanPhase({ plan: outlinePlan(), phaseId: "phase-1", llm });
    expect(detailed.phases[0]?.steps.map((step) => step.id)).toEqual([
      "phase-1_detail_1",
    ]);
  });

  it("keeps the outline phase instead of throwing when no attempt answers in content", async () => {
    const llm = fakeLlm([
      { content: "", reasoning: detailJson, finishReason: "stop" },
      { content: "", reasoning: detailJson, finishReason: "stop" },
    ]);
    const plan = outlinePlan();
    await expect(
      detailPlanPhase({ plan, phaseId: "phase-1", llm }),
    ).resolves.toBe(plan);
  });
});
