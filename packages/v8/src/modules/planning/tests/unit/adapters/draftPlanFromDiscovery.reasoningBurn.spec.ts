import { describe, expect, it } from "vitest";

import { draftPlanFromDiscovery } from "../../../adapters/llm/draftPlanFromDiscovery";
import { baseInput, fakeLlm } from "../../planningHarness";

const draft = {
  objective: "Profiles feature",
  verificationCommands: ["pnpm test"],
  steps: [
    {
      phaseHint: "change" as const,
      intent: "Phase 1 — Add profile catalog",
      actionSummary: "Create config/profiles.ts with the profile table",
      targetRefs: ["config/profiles.ts"],
      expectedOutcome: "Profiles are defined in config",
    },
    {
      phaseHint: "verify" as const,
      intent: "Verify profiles",
      actionSummary: "Run `pnpm test`",
      targetRefs: ["config/"],
      expectedOutcome: "Tests pass",
    },
  ],
};

const discoveryBrief = {
  schemaVersion: 1 as const,
  objective: "Profiles feature",
  filesRead: [{ path: "package.json", reason: "scripts" }],
  targets: [],
  proposedChangeSurfaces: [
    {
      path: "config/profiles.ts",
      actionHint: "Change",
      riskLevel: "medium" as const,
      evidence: "No profile catalog yet",
    },
  ],
  discoveredConstraints: [],
  verificationHints: [{ kind: "test" as const, reason: "Cover profiles" }],
  openQuestions: [],
  confidence: "high" as const,
};

type Reasoning = { enabled?: boolean; effort?: string } | undefined;

function recordingLlm(
  responses: Parameters<typeof fakeLlm>[0],
): { llm: never; reasoning: Reasoning[] } {
  const reasoning: Reasoning[] = [];
  const base = fakeLlm(responses);
  const llm = {
    ...base,
    async *complete(request: { reasoning?: Reasoning }) {
      reasoning.push(request.reasoning);
      yield* base.complete(request as never);
    },
  };
  return { llm: llm as never, reasoning };
}

describe("draftPlanFromDiscovery reasoning burn", () => {
  it("retries with thinking off when the first draft returned no text", async () => {
    const { llm, reasoning } = recordingLlm([
      { content: "", finishReason: "length" },
      { content: JSON.stringify(draft), finishReason: "stop" },
    ]);
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief }),
      discoveryBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps[0]?.intent).toContain("profile catalog");
    expect(reasoning[0]?.enabled).toBe(true);
    expect(reasoning[1]?.enabled).toBe(false);
  });

  it("keeps low thinking when the first draft left partial JSON", async () => {
    const { llm, reasoning } = recordingLlm([
      { content: "{", finishReason: "length" },
      { content: JSON.stringify(draft), finishReason: "stop" },
    ]);
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief }),
      discoveryBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    expect(reasoning[1]).toMatchObject({ enabled: true, effort: "low" });
  });
});
