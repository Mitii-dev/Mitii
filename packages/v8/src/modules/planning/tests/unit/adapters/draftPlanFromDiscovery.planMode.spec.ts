import { describe, expect, it } from "vitest";

import { draftPlanFromDiscovery } from "../../../adapters/llm/draftPlanFromDiscovery";
import { baseInput, fakeLlm } from "../../planningHarness";

const richDraft = {
  objective: "Multi-phase notes feature",
  steps: [
    {
      phaseHint: "change" as const,
      intent: "Add notes create API",
      actionSummary: "Create POST /notes",
      targetRefs: ["notes/create.ts"],
      expectedOutcome: "Notes can be created",
    },
    {
      phaseHint: "change" as const,
      intent: "Add notes list UI",
      actionSummary: "Render notes list",
      targetRefs: ["notes/List.tsx"],
      expectedOutcome: "List shows notes",
    },
    {
      phaseHint: "verify" as const,
      intent: "Cover create + list",
      actionSummary: "Add focused tests",
      targetRefs: ["notes/"],
      expectedOutcome: "Tests pass",
    },
  ],
};

const discoveryBrief = {
  schemaVersion: 1 as const,
  objective: "Multi-phase notes feature",
  filesRead: [{ path: "notes/README.md", reason: "Notes overview" }],
  targets: [],
  proposedChangeSurfaces: [
    {
      path: "notes/create.ts",
      actionHint: "Change",
      riskLevel: "medium" as const,
      evidence: "No create endpoint yet",
    },
  ],
  discoveredConstraints: [],
  verificationHints: [
    { kind: "test" as const, reason: "Cover create + list" },
  ],
  openQuestions: [],
  confidence: "high" as const,
};

describe("draftPlanFromDiscovery plan mode", () => {
  it("uses a higher token budget and accepts after compaction retry on truncate", async () => {
    const llm = fakeLlm([
      { content: "{", finishReason: "length" },
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const result = await draftPlanFromDiscovery({
      input: baseInput({
        mode: "plan",
        discoveryBrief,
      }),
      discoveryBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps.length).toBeGreaterThanOrEqual(2);
    expect(result.draft.steps[0]?.intent).toContain("notes create");
  });

  it("falls back to a schema-valid partial when retry also fails", async () => {
    const llm = fakeLlm([
      {
        content: JSON.stringify(richDraft),
        finishReason: "length",
      },
      { content: "not-json", finishReason: "length" },
    ]);
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief }),
      discoveryBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps[0]?.intent).toContain("notes create");
  });

  it("rejects truncated drafts in agent mode without accepting the partial", async () => {
    const llm = fakeLlm([
      {
        content: JSON.stringify(richDraft),
        finishReason: "length",
      },
    ]);
    const result = await draftPlanFromDiscovery({
      input: baseInput({
        mode: "agent",
        route: "execute",
        planningDepth: "internal",
        discoveryBrief,
      }),
      discoveryBrief,
      llm,
    });
    expect(result.ok).toBe(false);
  });
});
