import { RUNTIME_REASON_CODES } from "../../constants";
import type { PromptBudgetSketch } from "../store/PackTurn";
import { clampTurnMaximumOutputTokens } from "../budgets/ClampTurnMaximumOutputTokens";
import { resolveToolLoopMaxOutputTokens } from "../../../modules/window-budget";
import type {
  RuntimeModelMessage,
  RuntimeModelResponse,
} from "../../ports/RuntimeModelPort";

/** What the next tool-loop turn needs to know about the previous one. */
export interface LastTurnOutput {
  inputTokens?: number;
  /** Previous turn hit its output limit with no content and no tool call. */
  reasoningBurn?: boolean;
}

/**
 * Output ceiling for one tool-loop model turn, from the run's own prompt
 * budget (the window and output reserve the prompt was packed against) and
 * the provider-reported input size of the previous turn when known.
 *
 * An unbounded turn lets an endpoint without its own default generate until
 * the connection ends. Reaching this ceiling surfaces `finishReason: length`
 * and takes the existing truncation recovery path.
 *
 * After a reasoning burn the reserve is lifted to the window's tool-loop
 * ceiling so thinking cannot spend the whole turn again; leftover context
 * and the gateway's provider maximum still clamp the request.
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
  widenAfterReasoningBurn?: boolean;
}): number | undefined {
  const budget = params.promptBudget;
  if (!budget) return undefined;
  const reserved = params.widenAfterReasoningBurn
    ? Math.max(
        budget.outputReservedTokens,
        resolveToolLoopMaxOutputTokens(budget.contextWindowTokens),
      )
    : budget.outputReservedTokens;
  return clampTurnMaximumOutputTokens({
    reservedOutputTokens: reserved,
    contextWindowTokens: budget.contextWindowTokens,
    usedInputTokens: params.lastInputTokens ?? budget.totalUsedTokens,
    toolLoop: true,
  });
}

/** Spread-ready request field: present only when a limit is known. */
export function outputLimitField(
  promptBudget: Parameters<typeof resolveTurnOutputLimit>[0]["promptBudget"],
  lastTurn: LastTurnOutput = {},
): { maximumOutputTokens?: number } {
  const limit = resolveTurnOutputLimit({
    promptBudget,
    lastInputTokens: lastTurn.inputTokens,
    widenAfterReasoningBurn: lastTurn.reasoningBurn === true,
  });
  return limit === undefined ? {} : { maximumOutputTokens: limit };
}

type BurnCheckedResponse = Pick<
  RuntimeModelResponse,
  "finishReason" | "text" | "toolCalls"
> &
  Partial<Pick<RuntimeModelResponse, "reasonCodes">>;

/**
 * A length stop with no tool call whose answer is empty, or is only the
 * model's reasoning standing in for missing content.
 */
export function isReasoningBurn(response: BurnCheckedResponse): boolean {
  if (response.finishReason !== "length" || response.toolCalls.length > 0) {
    return false;
  }
  return (
    response.text.trim().length === 0 ||
    (response.reasonCodes ?? []).includes(
      RUNTIME_REASON_CODES.model_reasoning_as_answer,
    )
  );
}

export function nextLastTurn(
  previous: LastTurnOutput,
  response: BurnCheckedResponse & Pick<RuntimeModelResponse, "usage">,
): LastTurnOutput {
  return {
    inputTokens: response.usage?.inputTokens ?? previous.inputTokens,
    reasoningBurn: isReasoningBurn(response),
  };
}

export const REASONING_BURN_NOTE =
  "Your last reply used its whole output on thinking and made no tool call. " +
  "The plan is already decided: think briefly, then make one tool call now. " +
  "Keep each patch small; split large edits across calls.";

/** Extra user note after a reasoning burn; empty otherwise. */
export function reasoningBurnNote(
  lastTurn: LastTurnOutput,
): RuntimeModelMessage[] {
  return lastTurn.reasoningBurn
    ? [{ role: "user", content: REASONING_BURN_NOTE }]
    : [];
}
