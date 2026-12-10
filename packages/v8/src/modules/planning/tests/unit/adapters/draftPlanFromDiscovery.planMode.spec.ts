import { describe, expect, it } from "vitest";

import { draftPlanFromDiscovery } from "../../../adapters/llm/draftPlanFromDiscovery";
import { baseInput, fakeLlm } from "../../planningHarness";

const richDraft = {
  objective: "Multi-phase notes feature",
  verificationCommands: ["pnpm test"],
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
      actionSummary: "Run `pnpm test`",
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
  it("uses a large token budget and extends (does not shrink) after truncate", async () => {
    const requests: Array<{ maximumOutputTokens?: number; system?: string }> =
      [];
    const base = fakeLlm([
      { content: "{", finishReason: "length" },
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: {
        maximumOutputTokens?: number;
        messages?: Array<{ role: string; content: string }>;
      }) {
        requests.push({
          maximumOutputTokens: request.maximumOutputTokens,
          system: request.messages?.find((m) => m.role === "system")?.content,
        });
        yield* base.complete(request as never);
      },
    };
    const result = await draftPlanFromDiscovery({
      input: baseInput({
        mode: "plan",
        discoveryBrief,
      }),
      discoveryBrief,
      llm: llm as never,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps.length).toBeGreaterThanOrEqual(2);
    expect(result.draft.steps[0]?.intent).toContain("notes create");
    expect(requests[0]?.maximumOutputTokens).toBeGreaterThanOrEqual(32_000);
    expect(requests[1]?.system).toMatch(/CONTINUE|updating plan\.md/i);
    expect(requests[1]?.system).not.toMatch(/Max 8 steps/i);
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

  it("improvises once when dig readiness is capped_incomplete", async () => {
    const improvised = {
      ...richDraft,
      steps: [
        ...richDraft.steps,
        {
          phaseHint: "change" as const,
          intent: "Cover cases layout",
          actionSummary: "Inventory cases/ and wire migration slices",
          targetRefs: ["cases/"],
          expectedOutcome: "cases inventory complete",
        },
      ],
    };
    const llm = fakeLlm([
      { content: JSON.stringify(richDraft), finishReason: "stop" },
      { content: JSON.stringify(improvised), finishReason: "stop" },
    ]);
    const cappedBrief = {
      ...discoveryBrief,
      readiness: {
        progressPct: 58,
        status: "capped_incomplete" as const,
        gaps: ["cases/ layout not fully inventoried"],
      },
    };
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief: cappedBrief }),
      discoveryBrief: cappedBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.improvised).toBe(true);
    expect(result.draft.steps.some((step) => step.intent.includes("cases"))).toBe(
      true,
    );
  });

  it("skips improvise when dig readiness is ready and draft is solid", async () => {
    const llm = fakeLlm([
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const readyBrief = {
      ...discoveryBrief,
      readiness: {
        progressPct: 90,
        status: "ready" as const,
        gaps: [],
      },
    };
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief: readyBrief }),
      discoveryBrief: readyBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.improvised).toBeUndefined();
    expect(result.draft.steps).toHaveLength(richDraft.steps.length);
  });
});
