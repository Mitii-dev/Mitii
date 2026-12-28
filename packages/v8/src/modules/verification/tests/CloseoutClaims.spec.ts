import { describe, expect, it } from "vitest";

import {
  CLOSEOUT_CLAIM_CORRECTED,
  CLOSEOUT_CLAIM_CORRECTION_PREFIX,
  findCloseoutClaims,
} from "../index";

const classes = (text: string) => findCloseoutClaims(text).map((claim) => claim.claimClass);

describe("closeout claim table", () => {
  it("finds each claim class", () => {
    expect(classes("All work is complete and verified: 20 errors fixed.")).toEqual([
      "complete_and_working",
      "verified",
    ]);
    expect(classes("All 6/6 tests pass now.")).toEqual(["tests_pass"]);
    expect(classes("Checks are green.")).toEqual(["tests_pass"]);
    expect(classes("The CLI works as expected.")).toEqual(["complete_and_working"]);
    expect(classes("Nothing left undone.")).toEqual(["complete_and_working"]);
    expect(classes("Verified: checks passed.")).toEqual(["verified"]);
  });

  it("never matches negated forms or labels that report a non-pass", () => {
    for (const text of [
      "This is not verified yet.",
      "The tests could not pass on this machine.",
      "I couldn't get the tests passing.",
      "Verified: Failed via `npm run test`",
      "Verified: none",
      "Unverified changes remain.",
      "Verification failed: npm run test.",
      "status verified_success",
    ]) {
      expect(findCloseoutClaims(text), text).toEqual([]);
    }
  });

  it("judges negation per clause", () => {
    expect(classes("Build is not green. All tests pass.")).toEqual(["tests_pass"]);
  });

  it("exports a stable reason code and correction prefix", () => {
    expect(CLOSEOUT_CLAIM_CORRECTED).toBe("closeout_claim_corrected");
    expect(CLOSEOUT_CLAIM_CORRECTION_PREFIX.startsWith("Not verified:")).toBe(true);
    expect(findCloseoutClaims(`${CLOSEOUT_CLAIM_CORRECTION_PREFIX} "verified", but x.`)).toEqual([]);
  });
});
