import { describe, expect, it } from "vitest";

import { gatesAfterPlan } from "../../flow/steps/8-GatesAfterPlan";
import type { StepContext } from "../../flow/steps/StepContext";
import { StoreManager } from "../../helpers/store";

function thinPlan() {
  return {
    schemaVersion: 1 as const,
    objective: "Notes app multi-phase plan",
    phases: [
      {
        name: "Change",
        steps: [
          {
            id: "s1",
            intent: "UI shell in App.jsx",
            targetRefs: ["src/App.jsx"],
            expectedOutcome: "textarea + save + list testids",
          },
        ],
      },
    ],
  };
}

describe("gatesAfterPlan", () => {
  it("plan mode with a concrete artifact suspends plan_approval_required", async () => {
    const store = StoreManager.create("gap-1");
    store.setSlice("decision", {
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "drafted",
      hollowCheck: { ok: true },
    });
    store.setSlice("planArtifact", thinPlan());

    const ctx: StepContext = {
      input: { message: "plan notes", runId: "gap-1" },
      mode: "plan",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result?.status).toBe("suspended");
    expect(result?.kind).toBe("plan_approval_required");
    expect(result?.kind).not.toBe("clarification_required");
    expect(result?.payload?.clarifyOrigin).not.toBe("hollow_plan");
    expect(result?.payload?.nextOnApprove).toBe("host_build");
    expect(result?.payload?.planExitKind).toBe("complete_plan_ready");
    expect(result?.reasonCodes).toContain("plan_exit_host_build_via_suspend");
  });

  it("agent route=plan with a concrete artifact suspends for Build", async () => {
    const store = StoreManager.create("gap-agent-plan");
    store.setSlice("decision", {
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "drafted",
      hollowCheck: { ok: true },
    });
    store.setSlice("planArtifact", thinPlan());

    const ctx: StepContext = {
      input: { message: "plan notes", runId: "gap-agent-plan" },
      mode: "agent",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result?.status).toBe("suspended");
    expect(result?.kind).toBe("plan_approval_required");
    expect(result?.payload?.nextOnApprove).toBe("host_build");
  });

  it("agent route=plan clarifies instead of executing a hollow plan", async () => {
    const store = StoreManager.create("gap-agent-hollow");
    store.setSlice("decision", {
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "blocked",
      hollowCheck: { ok: false, reasonCode: "plan_quality_failed" },
    });
    store.setSlice("planArtifact", {
      schemaVersion: 1,
      objective: "Thin objective only",
      phases: [],
    });

    const ctx: StepContext = {
      input: { message: "plan notes", runId: "gap-agent-hollow" },
      mode: "agent",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result?.status).toBe("suspended");
    expect(result?.kind).toBe("clarification_required");
    expect(result?.payload?.clarifyOrigin).toBe("hollow_plan");
    expect(Array.isArray(result?.payload?.clarificationOptions)).toBe(true);
    expect(
      (result?.payload?.clarificationOptions as unknown[] | undefined)?.length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("grounds an agent hollow card in the ask and discovered files", async () => {
    const store = StoreManager.create("gap-agent-hollow-grounded");
    store.setSlice("decision", {
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "blocked",
      hollowCheck: { ok: false, reasonCode: "plan_quality_failed" },
    });
    store.setSlice("planArtifact", {
      schemaVersion: 1,
      objective: "Put profile definitions in config",
      openQuestions: [
        "What concrete files, symbols, and verify commands should each improvement cover?",
      ],
      contextReviewed: [
        { kind: "file", ref: "test/shared/config/testConfig.ts" },
      ],
      phases: [],
    });
    store.setSlice("discoveryBrief", {
      schemaVersion: 1,
      objective: "Put profile definitions in config",
      filesRead: [
        { path: "wdio.desktop.conf.ts", reason: "desktop conf" },
        { path: "README.md", reason: "docs" },
      ],
      targets: [],
      proposedChangeSurfaces: [
        {
          path: "test/shared/config/testConfig.ts",
          actionHint: "Change",
          riskLevel: "medium",
          evidence: "config surface",
        },
      ],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "high",
    });

    const ctx: StepContext = {
      input: {
        message: "Put profile definitions in config",
        runId: "gap-agent-hollow-grounded",
      },
      mode: "agent",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result?.kind).toBe("clarification_required");
    expect(result?.payload?.clarificationPrompt).toContain(
      "Put profile definitions in config",
    );
    expect(
      (result?.payload?.clarificationOptions as Array<{ label: string }>).some(
        (option) => /repair the plan|narrow the scope/i.test(option.label),
      ),
    ).toBe(false);
    expect(
      (result?.payload?.clarificationOptions as Array<{ id: string }>)[0]?.id,
    ).toBe("target:test/shared/config/testConfig.ts");
  });

  it("plan mode scope_fork emits recommended chips from clarifyDraft", async () => {
    const store = StoreManager.create("gap-scope-fork");
    store.setSlice("decision", {
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "drafted",
      hollowCheck: { ok: true },
    });
    store.setSlice("planArtifact", thinPlan());
    store.setSlice("planStrategy", {
      schemaVersion: 1,
      strategy: "clarify",
      rationale: "Ask forks across scopes.",
      skipDiscover: false,
      useBuildEvidence: false,
    });
    store.setSlice("clarifyDraft", {
      schemaVersion: 1,
      findings: ["Ask forks across scopes — pick A/B/C before Change steps."],
      scopeOptions: [
        { id: "focused", label: "A) Focused", detail: "One package" },
        { id: "broad", label: "B) Broad", detail: "Whole repo" },
      ],
    });

    const ctx: StepContext = {
      input: {
        message: "improve tests or architecture",
        runId: "gap-scope-fork",
      },
      mode: "plan",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result?.kind).toBe("clarification_required");
    expect(result?.payload?.clarifyOrigin).toBe("scope_fork");
    const options = result?.payload?.clarificationOptions as
      | Array<{ recommended?: boolean }>
      | undefined;
    expect(options?.length).toBeGreaterThanOrEqual(2);
    expect(options?.filter((option) => option.recommended)).toHaveLength(1);
  });

  it("unattended agent route=plan keeps hollow-plan clarification for a clean stop", async () => {
    const store = StoreManager.create("gap-auto-hollow");
    store.setSlice("decision", {
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "blocked",
      hollowCheck: { ok: false, reasonCode: "plan_quality_failed" },
    });
    store.setSlice("planArtifact", {
      schemaVersion: 1,
      objective: "Thin objective only",
      phases: [],
    });

    const ctx: StepContext = {
      input: {
        message: "restructure",
        runId: "gap-auto-hollow",
        origin: "automation",
      },
      mode: "agent",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result?.status).toBe("suspended");
    expect(result?.kind).toBe("clarification_required");
    expect(result?.payload?.clarifyOrigin).toBe("hollow_plan");
    expect(result?.reasonCodes).not.toContain(
      "gate_hollow_unattended_plan_approval",
    );
  });

  it("internal agent execute clarifies instead of running a hollow plan", async () => {
    const store = StoreManager.create("gap-internal-hollow");
    store.setSlice("decision", {
      route: "execute",
      planGate: "none",
      planningDepth: "internal",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "blocked",
      hollowCheck: { ok: false, reasonCode: "plan_quality_failed" },
    });
    store.setSlice("planArtifact", {
      schemaVersion: 1,
      objective: "Thin objective only",
      phases: [],
    });

    const ctx: StepContext = {
      input: { message: "fix it", runId: "gap-internal-hollow" },
      mode: "agent",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result?.status).toBe("suspended");
    expect(result?.kind).toBe("clarification_required");
    expect(result?.payload?.clarifyOrigin).toBe("hollow_plan");
  });

  it("unattended internal execute assumes the recommended repair instead of suspending", async () => {
    const store = StoreManager.create("gap-auto-internal-hollow");
    store.setSlice("decision", {
      route: "execute",
      planGate: "none",
      planningDepth: "internal",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "blocked",
      hollowCheck: { ok: false, reasonCode: "plan_hollow_open_questions" },
    });
    store.setSlice("planArtifact", {
      schemaVersion: 1,
      objective: "Install exact dependency versions",
      phases: [],
    });

    const ctx: StepContext = {
      input: {
        message: "Install specific dependency versions",
        runId: "gap-auto-internal-hollow",
        origin: "automation",
      },
      mode: "agent",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result).toBeUndefined();
    expect(store.getSlice("lastGate")).toBeUndefined();
    expect(ctx.input.message).toMatch(/\nClarification:/);
  });

  it("assumes the recommended repair after the clarify cap", async () => {
    const store = StoreManager.create("gap-cap-hollow");
    store.setSlice("clarifySuspendCount", 2);
    store.setSlice("decision", {
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "blocked",
      hollowCheck: { ok: false, reasonCode: "plan_quality_failed" },
    });
    store.setSlice("planArtifact", {
      schemaVersion: 1,
      objective: "Thin objective only",
      phases: [],
    });

    const ctx: StepContext = {
      input: { message: "plan notes", runId: "gap-cap-hollow" },
      mode: "agent",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result).toBeUndefined();
    expect(ctx.input.message).toMatch(/\nClarification:/);
  });

  it("plan mode does not offer Build when hollowCheck fails", async () => {
    const store = StoreManager.create("gap-2");
    store.setSlice("decision", {
      route: "plan",
      planGate: "required_before_execute",
      planningDepth: "visible",
      runDisposition: "continue",
      reasonCodes: [],
    });
    store.setSlice("planPipeline", {
      ran: true,
      planningStatus: "blocked",
      hollowCheck: { ok: false, reasonCode: "plan_quality_failed" },
    });
    store.setSlice("planArtifact", {
      schemaVersion: 1,
      objective: "Thin objective only",
      phases: [],
    });

    const ctx: StepContext = {
      input: { message: "plan notes", runId: "gap-2" },
      mode: "plan",
      store,
    };

    const result = await gatesAfterPlan(ctx);
    expect(result?.kind).not.toBe("clarification_required");
    expect(result?.kind).not.toBe("plan_approval_required");
  });
});
