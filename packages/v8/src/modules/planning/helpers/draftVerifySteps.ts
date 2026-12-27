import type { PlanArtifact, PlanStep, PlanningTaskEvidence } from "../contracts";
import { PLAN_STEP_PATH_LIMITS, PLANNING_WORKING_SET_POLICY } from "../rules";
import { doneOutcome } from "./draftPlanEvidence";
import { clipPhrase, step, uniqueStrings } from "./draftPlanShared";
import { isRepairIntent, scopeLabel } from "./draftPlanPhrases";
import { isNonTerminatingCommand } from "./nonTerminatingCommand";

/**
 * Fallback Verify for a plan without a model draft: one read-only row.
 * Discovered commands are listed as candidates in the text, never bound as
 * the step's command, because nothing has chosen which one fits the change.
 */
export function buildVerifySteps(
  evidence: PlanningTaskEvidence,
  objective: string,
  targetRefs: readonly string[],
  verification: PlanArtifact["verification"],
): PlanStep[] {
  const scope = scopeLabel(targetRefs);
  const shortObjective = clipPhrase(objective, 80);
  const riskLevel = evidence.risk === "low" ? "low" : "medium";
  const outcome = doneOutcome(evidence, shortObjective);
  const candidates = uniqueStrings(
    verification.commands.filter((command) => !isNonTerminatingCommand(command)),
  ).slice(0, PLANNING_WORKING_SET_POLICY.maxVerifySteps);

  const automated = verification.checks.filter(
    (check) => check !== "tests" && check.length > 0,
  );
  const wantsTests = verification.checks.includes("tests");
  const checkParts = [
    automated.length > 0 ? automated.join(", ") : undefined,
    wantsTests ? "focused tests" : undefined,
    ...verification.manualQa.map((item) => clipPhrase(item, 80)),
  ].filter((part): part is string => typeof part === "string" && part.length > 0);
  const checkText =
    checkParts.length > 0
      ? checkParts.join("; ")
      : "applicable automated and manual checks";
  const intent = isRepairIntent(evidence)
    ? `Verify the fix${scope}`
    : `Verify changes${scope}`;
  const readRefs = pickVerifyReadRefs(targetRefs, wantsTests);
  const action =
    candidates.length > 0
      ? `Run the narrowest of these checks that covers the changed files and exits on its own: ${candidates.map((command) => `\`${command}\``).join(", ")}. Confirm "${shortObjective}" still holds.`
      : `Run ${checkText} for the changed surfaces and confirm "${shortObjective}" still holds.`;

  const verifyStep = step(
    "step-verify",
    clipPhrase(intent, 200),
    readRefs,
    clipPhrase(action, 4_000),
    outcome,
    riskLevel,
  );
  delete verifyStep.verification;
  return [{ ...verifyStep, write: [] }];
}

function pickVerifyReadRefs(
  targetRefs: readonly string[],
  wantsTests: boolean,
): string[] {
  const limit = PLAN_STEP_PATH_LIMITS.mustRead;
  if (targetRefs.length === 0) {
    return [];
  }
  const tests = wantsTests
    ? targetRefs.filter(
        (ref) =>
          /\.(?:test|spec)\.\w+$/i.test(ref) ||
          /(?:^|\/)(?:__)?tests?(?:\/|$)/i.test(ref),
      )
    : [];
  return uniqueStrings([...tests, ...targetRefs]).slice(0, limit);
}
