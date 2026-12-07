import { describe, expect, it } from "vitest";

import { allowsVerifyRepairSeal } from "../../helpers/task/AllowsVerifyRepairSeal";

describe("allowsVerifyRepairSeal", () => {
  it("allows execute and unknown routes", () => {
    expect(allowsVerifyRepairSeal("execute")).toBe(true);
    expect(allowsVerifyRepairSeal(undefined)).toBe(true);
  });

  it("blocks review / answer / plan routes", () => {
    expect(allowsVerifyRepairSeal("repository_answer")).toBe(false);
    expect(allowsVerifyRepairSeal("direct_answer")).toBe(false);
    expect(allowsVerifyRepairSeal("clarify")).toBe(false);
    expect(allowsVerifyRepairSeal("diagnose")).toBe(false);
    expect(allowsVerifyRepairSeal("plan")).toBe(false);
  });
});
