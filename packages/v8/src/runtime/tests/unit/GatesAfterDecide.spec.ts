import { describe, expect, it } from "vitest";

import { assessDirection } from "../../../modules/request-understanding";
import { gatesAfterDecide } from "../../flow/steps/6-GatesAfterDecide";
import type { StepContext } from "../../flow/steps/StepContext";
import { StoreManager } from "../../helpers/store";

function vagueAskContext(runId: string): StepContext {
  const store = StoreManager.create(runId);
  const assessment = assessDirection({
    schemaVersion: 1,
    userCommand: "fix it",
    mode: "agent",
  });
  store.setSlice("assessment", assessment);
  store.setSlice("decision", {
    route: "clarify",
    planGate: "none",
    planningDepth: "none",
    runDisposition: "clarification_required",
    reasonCodes: [],
  });
  return {
    input: { message: "fix it", runId },
    mode: "agent",
    store,
  };
}

describe("gatesAfterDecide", () => {
  it("suspends early_decide with context and one recommended option", async () => {
    const ctx = vagueAskContext("gad-1");
    const result = await gatesAfterDecide(ctx);
    expect(result?.kind).toBe("clarification_required");
    expect(result?.payload?.clarifyOrigin).toBe("early_decide");
    const options = result?.payload?.clarificationOptions as
      | Array<{ recommended?: boolean }>
      | undefined;
    expect(options?.length).toBeGreaterThanOrEqual(2);
    expect(options?.filter((option) => option.recommended)).toHaveLength(1);
    expect(options?.[0]?.recommended).toBe(true);
    expect(
      (result?.payload?.clarificationContext as string[] | undefined)?.length,
    ).toBeGreaterThan(0);
  });

  it("assumes the recommended option after the clarify cap", async () => {
    const ctx = vagueAskContext("gad-cap");
    ctx.store.setSlice("clarifySuspendCount", 2);
    const result = await gatesAfterDecide(ctx);
    expect(result).toBeUndefined();
    expect(ctx.input.message).toMatch(/\nClarification:/);
    expect(
      ctx.store.getSlice<{ askUserSuggested?: boolean }>("assessment")
        ?.askUserSuggested,
    ).toBe(false);
  });
});
