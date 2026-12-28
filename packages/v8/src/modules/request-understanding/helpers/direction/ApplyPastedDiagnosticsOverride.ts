import type { DirectionAnalysisInput } from "../../contracts/input/DirectionAnalysisInput";
import {
  taskDirectionAssessmentSchema,
  type TaskDirectionAssessment,
} from "../../contracts/output/TaskDirectionAssessment";
import {
  assessPastedDiagnostics,
  PASTED_DIAGNOSTICS_ACT_REASON,
} from "../../rules/PastedDiagnosticsPolicy";

/** Ballot readings that would answer a bare diagnostics paste instead of fixing it. */
const NON_ACT_TASK_INTENTS = new Set<TaskDirectionAssessment["primaryTaskIntent"]>([
  "diagnose",
  "question",
  "review",
  "audit",
  "trace",
  "unclear",
]);

/**
 * After the officer votes: an Agent-mode ask that is only pasted diagnostics
 * with no question is a fix request. A ballot that reads it as diagnose,
 * question, or a clarification is moved to bugfix/act; other act readings
 * (feature, refactor, test, ...) are kept.
 */
export function applyPastedDiagnosticsOverride(
  input: DirectionAnalysisInput,
  ballot: TaskDirectionAssessment,
): TaskDirectionAssessment {
  const verdict = assessPastedDiagnostics({
    text: input.userCommand,
    mode: input.mode,
    readOnlyAsk: input.intentCues?.readOnlyAsk,
  });
  if (!verdict.act) return ballot;
  const readsAsAnswer =
    NON_ACT_TASK_INTENTS.has(ballot.primaryTaskIntent) ||
    ballot.interactionIntent !== "act" ||
    ballot.askUserSuggested;
  if (!readsAsAnswer) return ballot;
  return taskDirectionAssessmentSchema.parse({
    ...ballot,
    primaryTaskIntent: NON_ACT_TASK_INTENTS.has(ballot.primaryTaskIntent)
      ? "bugfix"
      : ballot.primaryTaskIntent,
    interactionIntent: "act",
    askUserSuggested: false,
    askUser: false,
    clarificationQuestions: [],
    reasonCodes: [...ballot.reasonCodes, PASTED_DIAGNOSTICS_ACT_REASON],
  });
}
