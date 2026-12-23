import { describe, expect, it } from "vitest";

import { adaptEngineResumeToRuntime } from "../../adapters/bridge/AdaptEngineResumeToRuntime";
import { runtimeResumeInputSchema } from "../../contracts/input/RuntimeResumeInput";
import { runEarlyPipeline } from "../../flow/RunEarlyPipeline";
import {
  HOST_POLICY_CARRY_SLICE,
  markSealedAssessmentReuse,
  mergeHostPolicyIntoResumeStart,
  pickHostPolicy,
  readHostPolicyCarry,
  recordHostPolicyCarry,
  takeSealedAssessment,
} from "../../helpers/carry";
import { buildStoreSnapshot } from "../../helpers/store/StoreSnapshot";
import { StoreManager } from "../../helpers/store";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";

const ASK = "add a unit test for the parser in src/parser.ts";

function slices(store: StoreManager) {
  return buildStoreSnapshot(store.getStore(), new Date().toISOString());
}

describe("host policy carry", () => {
  it("picks only policy fields and ignores per-turn material", () => {
    expect(
      pickHostPolicy({
        message: "do it",
        approvalMode: "never",
        explorationDepth: "deep",
        forcePlanningDepth: "internal",
        history: [],
      } as never),
    ).toEqual({
      approvalMode: "never",
      explorationDepth: "deep",
      forcePlanningDepth: "internal",
    });
  });

  it("keeps carried fields a thin start omits", () => {
    const store = StoreManager.create("carry-1");
    recordHostPolicyCarry(store, { approvalMode: "never", pinnedPaths: ["a.ts"] });
    const next = recordHostPolicyCarry(store, { message: "continue" });
    expect(next).toEqual({ approvalMode: "never", pinnedPaths: ["a.ts"] });
    expect(readHostPolicyCarry(slices(store).slices)).toEqual(next);
  });

  it("resume overrides win over the carried policy", () => {
    const start = mergeHostPolicyIntoResumeStart({
      carry: { approvalMode: "when_required", explorationDepth: "quick" },
      overrides: { approvalMode: "never" },
      turn: { runId: "r", message: "go", turnKind: "continue" },
    });
    expect(start).toMatchObject({
      approvalMode: "never",
      explorationDepth: "quick",
      runId: "r",
      message: "go",
      turnKind: "continue",
    });
  });

  it("a resumed run keeps the approval mode the run started with", async () => {
    const started = await runEarlyPipeline({
      start: { message: ASK, approvalMode: "never" },
      mode: "agent",
      runId: "carry-2",
    });
    const snapshot = slices(started.store);
    expect(snapshot.slices[HOST_POLICY_CARRY_SLICE]).toMatchObject({
      approvalMode: "never",
    });

    const resumedStart = mergeHostPolicyIntoResumeStart({
      carry: readHostPolicyCarry(snapshot.slices),
      turn: { runId: "carry-2", message: ASK, turnKind: "continue" },
    });
    expect(resumedStart.approvalMode).toBe("never");
    const resumed = await runEarlyPipeline({
      start: resumedStart,
      mode: "agent",
      runId: "carry-2",
      hydrateSnapshot: snapshot,
    });
    const grant = (resumed.decision as RuntimeDecisionSketch).toolGrant;
    expect(grant?.approvalMode).toBe("never");
  });

  it("a resumed run keeps the forced planning depth", async () => {
    const started = await runEarlyPipeline({
      start: {
        message: ASK,
        approvalMode: "never",
        forcePlanningDepth: "internal",
      },
      mode: "agent",
      runId: "carry-force",
    });
    expect((started.decision as RuntimeDecisionSketch).planningDepth).toBe(
      "internal",
    );
    const snapshot = slices(started.store);
    expect(snapshot.slices[HOST_POLICY_CARRY_SLICE]).toMatchObject({
      forcePlanningDepth: "internal",
    });

    const resumedStart = mergeHostPolicyIntoResumeStart({
      carry: readHostPolicyCarry(snapshot.slices),
      turn: { runId: "carry-force", message: ASK, turnKind: "continue" },
    });
    const resumed = await runEarlyPipeline({
      start: resumedStart,
      mode: "agent",
      runId: "carry-force",
      hydrateSnapshot: snapshot,
    });
    expect((resumed.decision as RuntimeDecisionSketch).planningDepth).toBe(
      "internal",
    );
  });

  it("a continue resume keeps an internal plan even without the lab force", async () => {
    const started = await runEarlyPipeline({
      start: {
        message: ASK,
        approvalMode: "never",
        forcePlanningDepth: "internal",
      },
      mode: "agent",
      runId: "carry-retain",
    });
    const snapshot = slices(started.store);
    const resumed = await runEarlyPipeline({
      start: {
        message: ASK,
        approvalMode: "never",
        runId: "carry-retain",
        turnKind: "continue",
      },
      mode: "agent",
      runId: "carry-retain",
      hydrateSnapshot: snapshot,
    });
    const decision = resumed.decision as RuntimeDecisionSketch;
    expect(decision.planningDepth).toBe("internal");
    expect(decision.reasonCodes).toContain("planning_depth_retained_internal");
  });

  it("without the carry a thin resume falls back to Guided (the defect)", async () => {
    const resumed = await runEarlyPipeline({
      start: { message: ASK, runId: "carry-3", turnKind: "continue" },
      mode: "agent",
      runId: "carry-3",
    });
    const grant = (resumed.decision as RuntimeDecisionSketch).toolGrant;
    expect(grant?.approvalMode).not.toBe("never");
  });
});

describe("sealed assessment reuse", () => {
  it("is one-shot and only applies when an assessment was sealed", () => {
    const store = StoreManager.create("seal-1");
    store.setSlice("assessment", { taskKind: "edit" });
    const flagged = markSealedAssessmentReuse(slices(store));
    expect(flagged?.slices.reuseSealedAssessment).toBe(true);

    const resumed = StoreManager.create("seal-1");
    resumed.hydrate(flagged!);
    expect(takeSealedAssessment(resumed)).toEqual({ taskKind: "edit" });
    expect(takeSealedAssessment(resumed)).toBeUndefined();

    const bare = StoreManager.create("seal-2");
    expect(markSealedAssessmentReuse(slices(bare))?.slices.reuseSealedAssessment)
      .toBeUndefined();
  });
});

describe("resume approval override contract", () => {
  it("forwards the host approval override from engine resume to runtime resume", () => {
    const adapted = adaptEngineResumeToRuntime({
      input: {
        schemaVersion: 1,
        runId: "r1",
        approvalMode: "never",
        planDecision: { decision: "approved" },
      } as never,
      fallbackMessage: "ask",
    });
    expect(adapted.approvalMode).toBe("never");
    expect(
      runtimeResumeInputSchema.parse({ runId: "r1", approvalMode: "never" })
        .approvalMode,
    ).toBe("never");
    expect(() =>
      runtimeResumeInputSchema.parse({ runId: "r1", approvalMode: "full" }),
    ).toThrow();
  });
});
