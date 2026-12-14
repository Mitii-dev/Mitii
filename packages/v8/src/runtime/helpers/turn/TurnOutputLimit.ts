import type { PromptBudgetSketch } from "../store/PackTurn";
import { clampTurnMaximumOutputTokens } from "../budgets/ClampTurnMaximumOutputTokens";

/**
 * Output ceiling for one tool-loop model turn, from the run's own prompt
 * budget (the window and output reserve the prompt was packed against) and
 * the provider-reported input size of the previous turn when known.
 *
 * An unbounded turn lets an endpoint without its own default generate until
 * the connection ends. Reaching this ceiling surfaces `finishReason: length`
 * and takes the existing truncation recovery path.
 * Returns `undefined` when the run has no prompt budget.
 */
export function resolveTurnOutputLimit(params: {
  promptBudget:
    | Pick<
        PromptBudgetSketch,
        "contextWindowTokens" | "outputReservedTokens" | "totalUsedTokens"
      >
    | undefined;
  lastInputTokens?: number;
}): number | undefined {
  const budget = params.promptBudget;
  if (!budget) return undefined;
  return clampTurnMaximumOutputTokens({
    reservedOutputTokens: budget.outputReservedTokens,
    contextWindowTokens: budget.contextWindowTokens,
    usedInputTokens: params.lastInputTokens ?? budget.totalUsedTokens,
    toolLoop: true,
  });
}

/** Spread-ready request field: present only when a limit is known. */
export function outputLimitField(
  promptBudget: Parameters<typeof resolveTurnOutputLimit>[0]["promptBudget"],
  lastInputTokens?: number,
): { maximumOutputTokens?: number } {
  const limit = resolveTurnOutputLimit({ promptBudget, lastInputTokens });
  return limit === undefined ? {} : { maximumOutputTokens: limit };
}
