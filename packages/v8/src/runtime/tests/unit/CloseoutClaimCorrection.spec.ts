import { describe, expect, it } from "vitest";

import { CLOSEOUT_CLAIM_CORRECTED } from "../../../modules/verification";
import {
  appendCampaignEnding,
  closeoutClaimCorrection,
  closeoutClaimReasonCodes,
} from "../../helpers/campaign/FinishTaskCampaign";

const MODEL_ANSWER = "All work is complete and verified: the 20 errors are fixed.";

describe("closeout claim correction", () => {
  it("adds one correction line under an unbacked claim and keeps the model's text", () => {
    const answer = appendCampaignEnding(MODEL_ANSWER, {
      status: "completed",
      complete: true,
      changedFiles: ["src/a.ts"],
      verifyVerdict: { outcome: "unverified" },
    });
    expect(answer?.startsWith(MODEL_ANSWER)).toBe(true);
    expect(answer).toContain("Not verified this run.");
    expect(answer).toContain(
      'Not verified: the answer above says "complete and verified", but no check verified this run.',
    );
    expect(closeoutClaimReasonCodes(answer)).toEqual([CLOSEOUT_CLAIM_CORRECTED]);
  });

  it("names the failed command and the environment case", () => {
    expect(
      closeoutClaimCorrection("All tests pass.", { outcome: "failed", command: "npm run test" }),
    ).toBe('Not verified: the answer above says "All tests pass", but verification failed (`npm run test`).');
    expect(closeoutClaimCorrection("Everything is working.", { outcome: "environment_limited" })).toContain(
      "the check could not run here",
    );
  });

  it("adds nothing for a passing verdict, an unknown verdict, or an honest answer", () => {
    expect(closeoutClaimCorrection(MODEL_ANSWER, { outcome: "passed" })).toBeUndefined();
    expect(closeoutClaimCorrection(MODEL_ANSWER, undefined)).toBeUndefined();
    expect(
      closeoutClaimCorrection("Fixed the 20 errors; the tests were not run.", { outcome: "unverified" }),
    ).toBeUndefined();
    expect(closeoutClaimReasonCodes("Changed src/a.ts.")).toEqual([]);
  });

  it("corrects even when no campaign ending applies", () => {
    expect(
      appendCampaignEnding("All tests pass.", { status: "failed", verifyVerdict: { outcome: "failed" } }),
    ).toBe('All tests pass.\n\nNot verified: the answer above says "All tests pass", but verification failed.');
  });
});
