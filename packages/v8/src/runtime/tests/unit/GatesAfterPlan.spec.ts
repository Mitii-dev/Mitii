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
