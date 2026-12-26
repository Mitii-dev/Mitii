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
    expect(requests[0]?.maximumOutputTokens).toBe(16_000);
    expect(requests[0]?.system).toMatch(/write/);
    expect(requests[0]?.system).toMatch(/mustRead/);
    expect(requests[0]?.system).toMatch(/verification/);
    expect(requests[0]?.system).toMatch(/expectedExit/);
    expect(requests[0]?.system).not.toMatch(/do not shorten for a token budget/);
    expect(requests[1]?.system).toMatch(/CONTINUE|updating plan\.md/i);
    expect(requests[1]?.system).not.toMatch(/Max 8 steps/i);
  });

  it("keeps the completed first draft when the quality retry is truncated", async () => {
    const unreadyFirst = {
      objective: "Completed first draft",
      steps: [
        {
          phaseHint: "change" as const,
          intent: "First draft change without verify",
          actionSummary: "Update notes/create.ts",
          targetRefs: ["notes/create.ts"],
          expectedOutcome: "Create endpoint exists",
        },
      ],
    };
    const truncatedPartial = {
      objective: "Partial quality retry",
      steps: [
        {
          phaseHint: "verify" as const,
          intent: "Lone verify fragment from truncated output",
          actionSummary: "Check notes",
          targetRefs: ["notes/"],
          expectedOutcome: "Fragment",
        },
      ],
    };
    const llm = fakeLlm([
      { content: JSON.stringify(unreadyFirst), finishReason: "stop" },
      { content: JSON.stringify(truncatedPartial), finishReason: "length" },
    ]);
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief }),
      discoveryBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps[0]?.intent).toContain("First draft change");
  });

  it("rejects a schema-valid partial when retry also fails", async () => {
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
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.warning).toMatch(/truncated/i);
  });

  it("uses the Plan-mode draft budget when Agent seals a visible plan", async () => {
    const requests: Array<{ maximumOutputTokens?: number }> = [];
    const base = fakeLlm([
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: { maximumOutputTokens?: number }) {
        requests.push({ maximumOutputTokens: request.maximumOutputTokens });
        yield* base.complete(request as never);
      },
    };
    const result = await draftPlanFromDiscovery({
      input: baseInput({
        mode: "agent",
        route: "plan",
        planningDepth: "visible",
        discoveryBrief,
      }),
      discoveryBrief,
      llm: llm as never,
    });
    expect(result.ok).toBe(true);
    expect(requests[0]?.maximumOutputTokens).toBe(16_000);
  });

  it("retries a truncated internal draft instead of accepting the partial", async () => {
    const llm = fakeLlm([
      {
        content: JSON.stringify(richDraft),
        finishReason: "length",
      },
      {
        content: JSON.stringify(richDraft),
        finishReason: "stop",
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
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps[0]?.intent).toContain("notes create");
  });

  it("rejects a truncated internal draft when the retry does not complete", async () => {
    const llm = fakeLlm([
      {
        content: JSON.stringify({
          ...richDraft,
          steps: [
            {
              ...richDraft.steps[0],
              intent: "Partial model draft that should be ignored",
            },
          ],
        }),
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
    if (result.ok) return;
    expect(result.warning).toMatch(/truncated/i);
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

  it("never spends a third model call: a corrective retry blocks the improvise pass", async () => {
    let calls = 0;
    const base = fakeLlm([
      { content: "{", finishReason: "length" },
      { content: JSON.stringify(richDraft), finishReason: "stop" },
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: unknown, context?: unknown) {
        calls += 1;
        yield* base.complete(request as never, context as never);
      },
    };
    const cappedBrief = {
      ...discoveryBrief,
      readiness: {
        progressPct: 40,
        status: "capped_incomplete" as const,
        gaps: ["more to read"],
      },
    };
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief: cappedBrief }),
      discoveryBrief: cappedBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    expect(calls).toBe(2);
  });

  it("retries empty truncated content with thinking off and ignores reasoning text", async () => {
    const efforts: Array<string | undefined> = [];
    const base = fakeLlm([
      {
        content: "",
        reasoning: '{"objective":"not a draft","steps":[]}',
        finishReason: "length",
      },
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: { reasoning?: { effort?: string } }) {
        efforts.push(request.reasoning?.effort);
        yield* base.complete(request as never);
      },
    };
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief }),
      discoveryBrief,
      llm: llm as never,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps[0]?.intent).toContain("notes create");
    expect(efforts[0]).toBe("medium");
    expect(efforts[1]).toBe("none");
  });

  it("continues a truncated JSON draft instead of restarting a longer plan", async () => {
    const prompts: string[] = [];
    const partial = '{"objective":"Multi-phase notes feature","steps":[{"phaseHint":"change"';
    const base = fakeLlm([
      { content: partial, finishReason: "length" },
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: {
        messages?: Array<{ role: string; content: string }>;
        reasoning?: { effort?: string };
      }) {
        prompts.push(
          request.messages?.find((message) => message.role === "user")?.content ??
            "",
        );
        yield* base.complete(request as never);
      },
    };
    const result = await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief }),
      discoveryBrief,
      llm: llm as never,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(prompts[1]).toContain("CONTINUE: Prior JSON was truncated");
    expect(prompts[1]).toContain(partial);
    expect(result.draft.steps[0]?.intent).toContain("notes create");
  });

  it("recovers a medium truncated draft with an outline from discovered files", async () => {
    const outline = {
      objective: "Multi-phase notes feature",
      verificationCommands: ["pnpm test"],
      phases: [
        { name: "Change", files: ["notes/create.ts"] },
        { name: "Verify", files: ["notes/"] },
      ],
    };
    const llm = fakeLlm([
      { content: "", reasoning: "thinking only", finishReason: "length" },
      { content: "", finishReason: "length" },
      { content: JSON.stringify(outline), finishReason: "stop" },
    ]);
    const result = await draftPlanFromDiscovery({
      input: baseInput({
        mode: "plan",
        discoveryBrief,
        evidence: {
          ...baseInput().evidence,
          taskSize: "medium",
        },
      }),
      discoveryBrief,
      llm,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps.some((step) => step.targetRefs.includes("notes/create.ts"))).toBe(
      true,
    );
  });

  it("lets the caller lower plan-mode draft reasoning effort", async () => {
    const efforts: Array<string | undefined> = [];
    const base = fakeLlm([
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: { reasoning?: { effort?: string } }) {
        efforts.push(request.reasoning?.effort);
        yield* base.complete(request as never);
      },
    };
    const readyBrief = {
      ...discoveryBrief,
      readiness: { progressPct: 90, status: "ready" as const, gaps: [] },
    };
    await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief: readyBrief }),
      discoveryBrief: readyBrief,
      llm,
      reasoningEffort: "low",
    });
    expect(efforts).toEqual(["low"]);
  });

  it("reserves separate thinking and JSON caps for internal drafts", async () => {
    const requests: Array<{
      maximumOutputTokens?: number;
      reasoning?: { effort?: string; maximumTokens?: number };
    }> = [];
    const base = fakeLlm([
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: {
        maximumOutputTokens?: number;
        reasoning?: { effort?: string; maximumTokens?: number };
      }) {
        requests.push({
          maximumOutputTokens: request.maximumOutputTokens,
          reasoning: request.reasoning,
        });
        yield* base.complete(request as never);
      },
    };
    const readyBrief = {
      ...discoveryBrief,
      readiness: { progressPct: 90, status: "ready" as const, gaps: [] },
    };
    await draftPlanFromDiscovery({
      input: baseInput({
        mode: "agent",
        route: "execute",
        planningDepth: "internal",
        discoveryBrief: readyBrief,
      }),
      discoveryBrief: readyBrief,
      llm,
    });
    expect(requests[0]?.maximumOutputTokens).toBe(12_000);
    expect(requests[0]?.reasoning?.maximumTokens).toBe(1_024);
    expect(requests[0]?.reasoning?.effort).toBe("low");
  });

  it("gives Plan-mode drafts the larger thinking and JSON caps", async () => {
    const requests: Array<{
      maximumOutputTokens?: number;
      reasoning?: { effort?: string; maximumTokens?: number };
    }> = [];
    const base = fakeLlm([
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: {
        maximumOutputTokens?: number;
        reasoning?: { effort?: string; maximumTokens?: number };
      }) {
        requests.push({
          maximumOutputTokens: request.maximumOutputTokens,
          reasoning: request.reasoning,
        });
        yield* base.complete(request as never);
      },
    };
    const readyBrief = {
      ...discoveryBrief,
      readiness: { progressPct: 90, status: "ready" as const, gaps: [] },
    };
    await draftPlanFromDiscovery({
      input: baseInput({ mode: "plan", discoveryBrief: readyBrief }),
      discoveryBrief: readyBrief,
      llm,
    });
    expect(requests[0]?.maximumOutputTokens).toBe(16_000);
    expect(requests[0]?.reasoning?.maximumTokens).toBe(4_096);
    expect(requests[0]?.reasoning?.effort).toBe("medium");
  });

  it("continues truncated JSON even when a partial object already coerced", async () => {
    const prompts: string[] = [];
    const truncated = JSON.stringify({
      ...richDraft,
      steps: richDraft.steps.slice(0, 1),
    });
    const base = fakeLlm([
      { content: truncated, finishReason: "length" },
      { content: JSON.stringify(richDraft), finishReason: "stop" },
    ]);
    const llm = {
      ...base,
      async *complete(request: {
        messages?: Array<{ role: string; content: string }>;
      }) {
        prompts.push(
          request.messages?.find((message) => message.role === "user")?.content ??
            "",
        );
        yield* base.complete(request as never);
      },
    };
    const result = await draftPlanFromDiscovery({
      input: baseInput({
        mode: "agent",
        route: "execute",
        planningDepth: "internal",
        discoveryBrief,
      }),
      discoveryBrief,
      llm: llm as never,
    });
    expect(result.ok).toBe(true);
    expect(prompts[1]).toContain("CONTINUE: Prior JSON was truncated");
  });
});
