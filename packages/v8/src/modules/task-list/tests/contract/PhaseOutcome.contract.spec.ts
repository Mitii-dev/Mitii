import { describe, expect, it } from "vitest";

import {
  DEFAULT_MAX_TASK_VERIFY_CHARS,
  phaseOutcomeClaimSchema,
  taskItemSchema,
} from "../../index";

const longCheck = `node -e "${"x".repeat(493)}"`;

describe("PhaseOutcome claim contract", () => {
  it("regression: verifiedBy accepts any command a verify row can declare", () => {
    expect(longCheck.length).toBeGreaterThan(400);
    expect(
      taskItemSchema.safeParse({ id: "v", title: "Verify", status: "active", verify: longCheck })
        .success,
    ).toBe(true);
    const parsed = phaseOutcomeClaimSchema.safeParse({
      outcome: "complete",
      summary: "Check exited 0.",
      verifiedBy: longCheck,
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts verifiedBy at the verify cap and rejects one character over", () => {
    const claim = (verifiedBy: string) =>
      phaseOutcomeClaimSchema.safeParse({ outcome: "complete", summary: "ok", verifiedBy });
    expect(claim("a".repeat(DEFAULT_MAX_TASK_VERIFY_CHARS)).success).toBe(true);
    expect(claim("a".repeat(DEFAULT_MAX_TASK_VERIFY_CHARS + 1)).success).toBe(false);
    expect(claim("   ").success).toBe(false);
  });

  it("still rejects verifiedBy on a blocked claim and unknown keys", () => {
    expect(
      phaseOutcomeClaimSchema.safeParse({ outcome: "blocked", summary: "no", verifiedBy: "npm test" })
        .success,
    ).toBe(false);
    expect(
      phaseOutcomeClaimSchema.safeParse({ outcome: "complete", summary: "ok", extra: 1 }).success,
    ).toBe(false);
  });
});
