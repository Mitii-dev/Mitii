import { describe, expect, it } from "vitest";

import {
  PENDING_APPROVAL_SUMMARY_MAX_CHARS,
  runtimePendingApprovalSchema,
} from "../../contracts/output/RuntimeRunResult";
import { buildPendingApprovalFromStore } from "../../helpers/parity/BuildPendingApprovalFromStore";

describe("buildPendingApprovalFromStore", () => {
  it("keeps the summary within the contract for a very long command", () => {
    const script = `console.log(${"x".repeat(3_000)})`;
    const approval = buildPendingApprovalFromStore({
      pending: {
        toolId: "run_command",
        invocationId: "call-1",
        args: { argv: ["node", "-e", script] },
        policyException: {
          toolId: "run_command",
          reason: "command_not_allowed",
          argv: ["node", "-e", script],
        },
      },
    });
    expect(approval?.summary?.length).toBe(PENDING_APPROVAL_SUMMARY_MAX_CHARS);
    expect(approval?.summary?.endsWith("…")).toBe(true);
    expect(() => runtimePendingApprovalSchema.parse(approval)).not.toThrow();
    // The complete call is still available to the approval card.
    expect(JSON.stringify(approval?.arguments)).toContain(script);
  });

  it("leaves a short summary untouched", () => {
    const approval = buildPendingApprovalFromStore({
      pending: {
        toolId: "run_command",
        invocationId: "call-2",
        args: { argv: ["pnpm", "test"] },
        policyException: {
          toolId: "run_command",
          reason: "command_not_allowed",
          argv: ["pnpm", "test"],
        },
      },
    });
    expect(approval?.summary).toContain("pnpm test");
    expect(approval?.summary?.endsWith("…")).toBe(false);
  });
});
