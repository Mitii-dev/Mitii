import { describe, expect, it } from "vitest";

import { AGENT_ENGINE_SCHEMA_VERSION } from "../../contracts/host/constants";
import { EchoLlmPort } from "../../../modules/model-gateway";
import { composeAgentEngine } from "../../adapters/compose/ComposeAgentEngine";
import {
  createAgentRunHandleFromRuntimeResult,
  mapRuntimeGateToSuspensionKind,
} from "../../adapters/bridge/AgentRunHandleFromRuntimeResult";
import { adaptEngineResumeToRuntime } from "../../adapters/bridge/AdaptEngineResumeToRuntime";
import { agentEngineResumeInputSchema } from "../../contracts/host/input/AgentEngineInput";

describe("runtime shell bridge", () => {
  it("maps mutation gate to approval_required", () => {
    expect(mapRuntimeGateToSuspensionKind("mutation_approval_required")).toBe(
      "approval_required",
    );
  });

  it("builds AgentRunHandle from suspended RuntimeRunResult", async () => {
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "bridge-1",
      status: "suspended",
      route: "clarify",
      gateKind: "clarification_required",
      reasonCodes: ["runtime_start_suspended"],
    });
    const result = await handle.result;
    expect(result.status).toBe("suspended");
    expect(result.suspension?.kind).toBe("clarification_required");
    expect(result.reasonCodes).toContain("clarification_suspended");
  });

  it("forwards hollow_plan clarifyOrigin onto suspension", async () => {
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "bridge-hollow",
      status: "suspended",
      route: "plan",
      gateKind: "clarification_required",
      clarificationPrompt: "Plan needed before building.",
      clarifyOrigin: "hollow_plan",
      reasonCodes: ["gate_clarify_hollow_plan", "runtime_start_plan_gate"],
    });
    const result = await handle.result;
    expect(result.suspension).toMatchObject({
      kind: "clarification_required",
      clarifyOrigin: "hollow_plan",
      clarificationPrompt: "Plan needed before building.",
    });
  });

  it("forwards clarification options, context, and one recommended choice", async () => {
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "bridge-clarify-card",
      status: "suspended",
      route: "clarify",
      gateKind: "clarification_required",
      clarificationPrompt: "What should I fix?",
      clarifyOrigin: "early_decide",
      clarificationContext: ["The ask does not name a file."],
      clarificationOptions: [
        {
          id: "outcome:investigate",
          label: "Investigate first",
          recommended: true,
          reason: "No target is named.",
        },
        { id: "outcome:act", label: "Make a targeted change" },
      ],
      reasonCodes: ["gate_clarify_after_decide", "runtime_start_suspended"],
    });
    const result = await handle.result;
    expect(result.schemaVersion).toBe(1);
    expect(result.suspension?.clarificationContext).toEqual([
      "The ask does not name a file.",
    ]);
    expect(result.suspension?.clarificationOptions?.[0]).toMatchObject({
      id: "outcome:investigate",
      recommended: true,
    });
  });

  it("forwards taskList progress and nextAction on completed execute", async () => {
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "bridge-progress",
      status: "completed",
      route: "execute",
      answer: "HTTP slice landed.",
      taskList: {
        schemaVersion: 1,
        source: "plan",
        items: [
          { id: "t1", title: "HTTP", status: "done" },
          { id: "t2", title: "React cases", status: "pending" },
        ],
      },
      progress: {
        planCompletedCount: 1,
        planTotalCount: 2,
        doneCount: 1,
        pendingCount: 1,
        nextTitle: "React cases",
        openTitles: ["React cases"],
      },
      completedPlanStepIds: ["t1"],
      nextAction: {
        kind: "continue_checklist",
        prompt: "Continue with the next plan item: React cases",
      },
      reasonCodes: ["runtime_start_completed", "runtime_slice_next_action"],
    });
    const result = await handle.result;
    expect(result.taskList?.items).toHaveLength(2);
    expect(result.progress?.nextTitle).toBe("React cases");
    expect(result.completedPlanStepIds).toEqual(["t1"]);
    expect(result.nextAction).toMatchObject({
      kind: "continue_checklist",
      prompt: expect.stringContaining("React cases"),
    });
  });

  it("reports a run that ended with open desk work as completion=partial", async () => {
    const partial = await createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "bridge-partial",
      status: "partially_completed",
      route: "execute",
      answer: "Phase 1 landed.",
      reasonCodes: ["runtime_start_completed"],
    }).result;
    expect(partial.status).toBe("completed");
    expect(partial.completion).toBe("partial");

    const full = await createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "bridge-full",
      status: "completed",
      route: "execute",
      answer: "All done.",
      reasonCodes: ["runtime_start_completed"],
    }).result;
    expect(full.completion).toBeUndefined();
  });

  it("attaches pendingApproval onto suspension for mutation gates", async () => {
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "bridge-appr",
      status: "suspended",
      route: "execute",
      gateKind: "mutation_approval_required",
      pendingApproval: {
        approvalId: "appr_inv_1",
        fingerprint: "fp_delete",
        toolName: "delete_file",
        callId: "inv_1",
        paths: ["tsconfig.json"],
        arguments: { path: "tsconfig.json" },
        summary: "path=tsconfig.json",
      },
      reasonCodes: ["runtime_start_mutation_gate"],
    });
    const result = await handle.result;
    expect(result.status).toBe("suspended");
    expect(result.suspension?.kind).toBe("approval_required");
    expect(result.suspension?.approval).toMatchObject({
      approvalId: "appr_inv_1",
      toolName: "delete_file",
      callId: "inv_1",
      paths: ["tsconfig.json"],
    });
    expect(result.suspension?.rationale).toMatch(/delete_file/);
    expect(result.suspension?.rationale).toMatch(/tsconfig\.json/);
  });

  it("adaptEngineResumeToRuntime maps approval to mutation target", () => {
    const adapted = adaptEngineResumeToRuntime({
      input: {
        schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
        runId: "r1",
        approval: { approvalId: "a1", decision: "approved" },
      },
      fallbackMessage: "refactor packages/v8/src/runtime",
      mode: "agent",
    });
    expect(adapted).toMatchObject({
      decision: "approve",
      target: "mutation",
    });
  });

  it("adaptEngineResumeToRuntime keeps fallback message on clarify", () => {
    const adapted = adaptEngineResumeToRuntime({
      input: {
        schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
        runId: "r-clarify",
        clarificationAnswer: "go ahead",
      },
      fallbackMessage:
        "redesign HTTP checks and add React cases that prove it",
      mode: "agent",
    });
    expect(adapted.decision).toBe("clarify_answer");
    expect(adapted.clarifyAnswer).toBe("go ahead");
    expect(adapted.message).toContain("redesign HTTP checks");
    expect(adapted.message).not.toBe("go ahead");
  });

  it("adaptEngineResumeToRuntime maps plan Build clearContextOnBuild (D21)", () => {
    const adapted = adaptEngineResumeToRuntime({
      input: {
        schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
        runId: "r-build",
        planDecision: {
          decision: "approved",
          clearContextOnBuild: true,
        },
      },
      fallbackMessage: "migrate packages/cases",
      mode: "plan",
    });
    expect(adapted).toMatchObject({
      decision: "approve",
      target: "plan",
      clearContextOnBuild: true,
    });
  });

  it("adaptEngineResumeToRuntime defaults Build to clear context and living revise", () => {
    const adapted = adaptEngineResumeToRuntime({
      input: {
        schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
        runId: "r-build-default",
        planDecision: { decision: "approved" },
      },
      fallbackMessage: "migrate packages/cases",
      mode: "plan",
    });
    expect(adapted.clearContextOnBuild).toBe(true);
    expect(adapted.livingPlanReviseEnabled).toBe(true);
  });

  it("adaptEngineResumeToRuntime keeps explicit Build opt-out", () => {
    const adapted = adaptEngineResumeToRuntime({
      input: {
        schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
        runId: "r-build-opt-out",
        planDecision: {
          decision: "approved",
          clearContextOnBuild: false,
          livingPlanReviseEnabled: false,
        },
      },
      fallbackMessage: "migrate packages/cases",
      mode: "plan",
    });
    expect(adapted.clearContextOnBuild).toBe(false);
    expect(adapted.livingPlanReviseEnabled).toBe(false);
  });

  it("adaptEngineResumeToRuntime maps livingPlanReviseEnabled (W9)", () => {
    const adapted = adaptEngineResumeToRuntime({
      input: {
        schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
        runId: "r-living",
        planDecision: {
          decision: "approved",
          clearContextOnBuild: true,
          livingPlanReviseEnabled: true,
        },
      },
      fallbackMessage: "migrate packages/cases",
      mode: "plan",
    });
    expect(adapted).toMatchObject({
      decision: "approve",
      target: "plan",
      livingPlanReviseEnabled: true,
    });
  });

  it("adaptEngineResumeToRuntime keeps the saved plan path on Build", () => {
    const adapted = adaptEngineResumeToRuntime({
      input: {
        schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
        runId: "r-path",
        planDecision: {
          decision: "approved",
          clearContextOnBuild: true,
        },
        savedPlanPath: " .mitii/plans/notes-plan.md ",
      },
      fallbackMessage: "migrate packages/cases",
      mode: "plan",
    });
    expect(adapted.savedPlanPath).toBe(".mitii/plans/notes-plan.md");
    expect(
      agentEngineResumeInputSchema.parse({
        schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
        runId: "r-path",
        planDecision: { decision: "approved" },
        savedPlanPath: ".mitii/plans/notes-plan.md",
      }).savedPlanPath,
    ).toBe(".mitii/plans/notes-plan.md");
  });

  it("preferRuntimeShell routes engine.start through runtime", async () => {
    const llm = new EchoLlmPort();
    const { engine, runtime } = composeAgentEngine({
      understandingLlm: llm,
      runLlm: llm,
      enablePlanning: false,
      preferRuntimeShell: true,
    });
    expect(runtime.stepIds[0]).toBe("1-window-policy");

    const handle = engine.start({
      schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
      request: {
        sessionId: "s1",
        mode: "ask",
        userMessage: "fix it",
        workspace: { workspaceId: "ws1" },
      },
    });
    const result = await handle.result;
    expect(result.status).toBe("suspended");
    expect(result.route).toBe("clarify");
    expect(result.suspension?.kind).toBe("clarification_required");
  });
});
