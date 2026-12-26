import { describe, expect, it } from "vitest";

import { draftPlanFromDiscovery } from "../../../adapters/llm/draftPlanFromDiscovery";
import { baseInput, fakeLlm } from "../../planningHarness";

const richDraft = {
  objective: "Add config-driven run profiles",
  verificationCommands: ["npm test"],
  findings: ["Profiles currently live in WDIO conf files."],
  steps: [
    {
      phaseHint: "change" as const,
      intent: "Phase 1 — Add the profile registry",
      actionSummary: "Create test/shared/config/runProfiles.ts",
      targetRefs: ["test/shared/config/runProfiles.ts"],
      expectedOutcome: "Registry exists",
    },
    {
      phaseHint: "change" as const,
      intent: "Phase 2 — Wire the CLI",
      actionSummary: "Add npm run test:profile",
      targetRefs: ["package.json"],
      expectedOutcome: "CLI selects a profile",
    },
    {
      phaseHint: "verify" as const,
      intent: "Verify profile listing",
      actionSummary: "Run `npm run profiles:list`",
      targetRefs: ["package.json"],
      expectedOutcome: "Profiles print",
    },
  ],
};

const discoveryBrief = {
  schemaVersion: 1 as const,
  objective: "Add config-driven run profiles",
  filesRead: [{ path: "package.json", reason: "scripts" }],
  targets: [],
  proposedChangeSurfaces: [
    {
      path: "package.json",
      actionHint: "Change",
      riskLevel: "medium" as const,
      evidence: "scripts live here",
    },
  ],
  discoveredConstraints: [],
  verificationHints: [{ kind: "test" as const, reason: "suite tests" }],
  openQuestions: [],
  confidence: "high" as const,
};

function largeInput() {
  return baseInput({
    mode: "plan",
    route: "plan",
    planningDepth: "visible",
    discoveryBrief,
    evidence: {
      ...baseInput().evidence,
      taskSize: "large",
    },
  });
}

describe("draftPlanFromDiscovery large tasks", () => {
  it("drafts the full discovered plan instead of an outline", async () => {
    const systems: string[] = [];
    const requests: Array<{ maximumOutputTokens?: number }> = [];
    const base = fakeLlm([
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: {
        maximumOutputTokens?: number;
        messages?: Array<{ role: string; content: string }>;
      }) {
        requests.push({ maximumOutputTokens: request.maximumOutputTokens });
        systems.push(
          request.messages?.find((message) => message.role === "system")
            ?.content ?? "",
        );
        yield* base.complete(request as never);
      },
    };

    const result = await draftPlanFromDiscovery({
      input: largeInput(),
      discoveryBrief,
      llm: llm as never,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(systems[0]).toContain("already looked at the repository");
    expect(systems[0]).not.toContain("Draft a plan OUTLINE only");
    expect(requests[0]?.maximumOutputTokens).toBe(16_000);
    expect(result.draft.steps.map((step) => step.intent)).toEqual([
      "Phase 1 — Add the profile registry",
      "Phase 2 — Wire the CLI",
      "Verify profile listing",
    ]);
    expect(result.draft.findings).toEqual([
      "Profiles currently live in WDIO conf files.",
    ]);
  });

  it("recovers a named-phase outline only after the full draft truncates twice", async () => {
    const outline = {
      objective: "Add config-driven run profiles",
      verificationCommands: ["npm test"],
      phases: [
        {
          name: "Change: Profile catalog and resolver",
          files: ["test/shared/config/runProfiles.ts"],
        },
        {
          name: "Change: Profile CLI and npm scripts",
          files: ["package.json"],
        },
        { name: "Verify", files: ["package.json"] },
      ],
    };
    const systems: string[] = [];
    const base = fakeLlm([
      { content: "", reasoning: "thinking only", finishReason: "length" },
      { content: "{", finishReason: "length" },
      { content: JSON.stringify(outline), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: {
        messages?: Array<{ role: string; content: string }>;
      }) {
        systems.push(
          request.messages?.find((message) => message.role === "system")
            ?.content ?? "",
        );
        yield* base.complete(request as never);
      },
    };

    const result = await draftPlanFromDiscovery({
      input: largeInput(),
      discoveryBrief,
      llm: llm as never,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(systems[0]).toContain("already looked at the repository");
    expect(systems[2]).toContain("Draft a plan OUTLINE only");
    expect(result.draft.steps.map((step) => step.intent)).toEqual([
      "Outline — Phase 1 — Profile catalog and resolver",
      "Outline — Phase 2 — Profile CLI and npm scripts",
      "Outline — Verify",
    ]);
  });
});
