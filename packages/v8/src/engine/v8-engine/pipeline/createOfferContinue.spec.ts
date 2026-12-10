import { describe, expect, it } from "vitest";

import { ToolCallCache } from "../internal/ToolCallCache";
import { createOfferContinue } from "./createOfferContinue";
import type { ExecutionDecision } from "../../../modules/decision-policy";

function minimalDecision(): ExecutionDecision {
  return {
    route: "execute",
    toolGrant: {
      maximumWorkspaceEffect: "write",
      pathScopes: ["."],
    },
    reasonCodes: [],
  } as unknown as ExecutionDecision;
}

describe("createOfferContinue", () => {
  it("reads live continueOverrideCount after streak reset", () => {
    let continueOverrideCount = 3;
    const reasonCodes: string[] = [];
    const offer = createOfferContinue({
      messages: [],
      toolCache: new ToolCallCache(),
      changedFiles: [],
      mutationCheckpointIds: [],
      getDecision: () => minimalDecision(),
      getContinueOverrideCount: () => continueOverrideCount,
      maxContinueOverrides: 4,
      getTaskList: () => undefined,
      mutationRequired: true,
      reasonCodes: reasonCodes as never[],
    });

    const before = offer("exploration_stall", "still going");
    expect(before.kind).toBe("continue_required");
    if (before.kind === "continue_required") {
      expect(before.continueOverrideCount).toBe(3);
    }

    continueOverrideCount = 0;
    const afterReset = offer("exploration_stall", "progressed");
    expect(afterReset.kind).toBe("continue_required");
    if (afterReset.kind === "continue_required") {
      expect(afterReset.continueOverrideCount).toBe(0);
    }
  });
});
