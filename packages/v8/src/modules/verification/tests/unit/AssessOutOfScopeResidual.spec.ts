import { describe, expect, it } from "vitest";

import type {
  VerificationCheckResult,
  VerificationDiagnostic,
} from "../../contracts";
import { VERIFICATION_REASON_CODES } from "../../constants";
import { assessTaskRelevantEvidence } from "../../helpers/AssessTaskRelevantEvidence";
import { recommendCompletion } from "../../flow/steps/7-recommend-completion";

const verification = {
  required: true,
  minimumEvidence: ["diagnostics", "diff_review"],
  allowUnavailable: true,
} as const;

function rootTypecheck(outcome: VerificationCheckResult["outcome"]): VerificationCheckResult {
  return {
    checkId: "root:typecheck",
    kind: "typecheck",
    projectId: "root",
    outcome,
    label: "root:typecheck",
    evidenceSource: "manifest",
    summary: `typecheck/${outcome}`,
  };
}

function tsError(path: string, checkId = "root:typecheck"): VerificationDiagnostic {
  return {
    checkId,
    path,
    severity: "error",
    message: "Class 'NavigationPage' incorrectly extends base class 'BasePage'.",
    code: "TS2415",
    startLine: 10,
    source: "typescript",
  };
}

const changedFiles = ["scripts/runProfile.ts", "config/profiles.ts"];

describe("assessTaskRelevantEvidence out-of-scope compile residuals", () => {
  it("accepts a failed typecheck whose only error is in an unchanged file", () => {
    const assessment = assessTaskRelevantEvidence({
      verification,
      checks: [rootTypecheck("failed")],
      diagnostics: [tsError("test/Desktop/pages/NavigationPage.ts")],
      changedFiles,
    });
    expect(assessment).toMatchObject({
      shouldAccept: true,
      residualKind: "out_of_scope_preexisting",
      reasonCodes: ["residual_out_of_scope_preexisting"],
    });
  });

  it("accepts a failed diagnostics check whose only error is in an unchanged file", () => {
    const diagnosticsCheck: VerificationCheckResult = {
      ...rootTypecheck("failed"),
      checkId: "root:diagnostics",
      kind: "diagnostics",
      label: "root:diagnostics",
    };
    const assessment = assessTaskRelevantEvidence({
      verification,
      checks: [diagnosticsCheck],
      diagnostics: [tsError("test/Desktop/pages/NavigationPage.ts", "root:diagnostics")],
      changedFiles,
    });
    expect(assessment).toMatchObject({
      shouldAccept: true,
      residualKind: "out_of_scope_preexisting",
    });
  });

  it("rejects when the same error is in a changed file", () => {
    const assessment = assessTaskRelevantEvidence({
      verification,
      checks: [rootTypecheck("failed")],
      diagnostics: [
        tsError("test/Desktop/pages/NavigationPage.ts"),
        tsError("scripts/runProfile.ts"),
      ],
      changedFiles,
    });
    expect(assessment.shouldAccept).toBe(false);
    expect(assessment.reasonCodes).toEqual(["checks_failed"]);
  });

  it("rejects a failed typecheck with no parsed errors", () => {
    const assessment = assessTaskRelevantEvidence({
      verification,
      checks: [rootTypecheck("failed")],
      diagnostics: [],
      changedFiles,
    });
    expect(assessment.shouldAccept).toBe(false);
  });

  it("rejects when the errors belong to another check", () => {
    const assessment = assessTaskRelevantEvidence({
      verification,
      checks: [rootTypecheck("failed")],
      diagnostics: [tsError("test/Desktop/pages/NavigationPage.ts", "pkg:build")],
      changedFiles,
    });
    expect(assessment.shouldAccept).toBe(false);
  });

  it("rejects when there is no change scope to compare against", () => {
    const assessment = assessTaskRelevantEvidence({
      verification,
      checks: [rootTypecheck("failed")],
      diagnostics: [tsError("test/Desktop/pages/NavigationPage.ts")],
      changedFiles: [],
    });
    expect(assessment.shouldAccept).toBe(false);
  });

  it("rejects absolute error paths it cannot compare with workspace paths", () => {
    const assessment = assessTaskRelevantEvidence({
      verification,
      checks: [rootTypecheck("failed")],
      diagnostics: [tsError("/repo/scripts/runProfile.ts")],
      changedFiles,
    });
    expect(assessment.shouldAccept).toBe(false);
  });

  it("still rejects a failed test alongside an out-of-scope typecheck", () => {
    const assessment = assessTaskRelevantEvidence({
      verification: { ...verification, minimumEvidence: ["tests"] },
      checks: [
        rootTypecheck("failed"),
        {
          checkId: "root:test",
          kind: "test",
          projectId: "root",
          outcome: "failed",
          label: "root:test",
          evidenceSource: "manifest",
          summary: "1 failing",
        },
      ],
      diagnostics: [
        tsError("test/Desktop/pages/NavigationPage.ts"),
        {
          checkId: "root:test",
          path: "scripts/runProfile.test.ts",
          severity: "error",
          message: "AssertionError: expected 2 to be 3",
          source: "test",
        },
      ],
      changedFiles: [...changedFiles, "scripts/runProfile.test.ts"],
    });
    expect(assessment.shouldAccept).toBe(false);
  });
});

describe("recommendCompletion with pre-existing errors only", () => {
  it("completes as implemented_unverified with the residual code, not a failure", () => {
    const recommendation = recommendCompletion({
      verification,
      checks: [rootTypecheck("failed")],
      cancelled: false,
      staleStateRisk: false,
      stateUnavailable: false,
      diagnostics: [tsError("test/Desktop/pages/NavigationPage.ts")],
      changedFiles,
      askScopePaths: changedFiles,
    });
    expect(recommendation).toEqual({
      status: "implemented_unverified",
      reasonCodes: ["residual_out_of_scope_preexisting"],
    });
  });

  it("publishes the residual code in the reason code contract", () => {
    expect(VERIFICATION_REASON_CODES).toContain("residual_out_of_scope_preexisting");
  });
});
