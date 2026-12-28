import { describe, expect, it } from "vitest";

import type { TaskList } from "../../../modules/task-list";
import { TOOL_ARGS_JSON_STRING_COERCED } from "../../../tool-runtime";
import { recordPhaseOutcome } from "../../helpers/campaign/RecordPhaseOutcome";
import { StoreManager } from "../../helpers/store";
import { applyTaskSettleToStore } from "../../helpers/task";

function storeWithReadTarget() {
  const store = StoreManager.create("phase-outcome-coercion");
  store.setSlice<TaskList>("taskList", {
    schemaVersion: 1,
    source: "plan",
    purpose: "execution",
    items: [
      { id: "p1", title: "Tag specs", status: "active", settleOn: "writes", write: ["a.spec.ts"] },
      { id: "p2", title: "Verify", status: "pending", settleOn: "verify", verify: "npm test" },
    ],
  });
  applyTaskSettleToStore({
    store,
    args: { path: "a.spec.ts" },
    toolId: "read_file",
    effect: "read",
    status: "succeeded",
  });
  return store;
}

describe("recordPhaseOutcome argument coercion", () => {
  it("regression: accepts `unchanged` sent as a JSON string and notes the coercion", () => {
    const store = storeWithReadTarget();
    const result = recordPhaseOutcome({
      store,
      args: {
        outcome: "complete",
        summary: "Already tagged.",
        unchanged: '[{"path":"a.spec.ts","reason":"already carries [smoke]"}]',
      },
    });
    expect(result).toMatchObject({ ok: true, reasonCode: "outcome_accepted", settled: true });
    expect(result.reasonCodes).toContain(TOOL_ARGS_JSON_STRING_COERCED);
  });

  it("does not note coercion for well-formed arguments", () => {
    const result = recordPhaseOutcome({
      store: storeWithReadTarget(),
      args: {
        outcome: "complete",
        summary: "Already tagged.",
        unchanged: [{ path: "a.spec.ts", reason: "already carries [smoke]" }],
      },
    });
    expect(result.ok).toBe(true);
    expect(result.reasonCodes).not.toContain(TOOL_ARGS_JSON_STRING_COERCED);
  });

  it("still rejects unknown keys after coercion", () => {
    const result = recordPhaseOutcome({
      store: storeWithReadTarget(),
      args: { outcome: "complete", summary: "x", unchanged: "[]", extra: true },
    });
    expect(result).toMatchObject({ ok: false, reasonCode: "invalid_arguments" });
  });
});
