import type { PlanClarifyDraft } from "../../../modules/planning";
import { formatClarifyAsAnswer } from "../../../modules/planning";
import { parseClarificationOptionId } from "../../../modules/request-understanding";

import type {
  ClarificationOptionPayload,
  ClarificationSession,
  ClarificationSessionOption,
} from "./ClarificationTypes";
import { normalizeClarificationPayload } from "./NormalizeClarificationPayload";

/**
 * Build Plan-mode clarify suspension: findings answer + A/B/C chip options.
 */
export function buildPlanClarifySuspension(draft: PlanClarifyDraft): {
  answer: string;
  clarificationPrompt: string;
  clarificationOptions: ClarificationOptionPayload[];
  clarificationSession: ClarificationSession;
} {
  const answer = formatClarifyAsAnswer(draft);
  const sessionOptions: ClarificationSessionOption[] = [
    ...draft.scopeOptions,
    ...(draft.deliveryOptions ?? []),
  ]
    .slice(0, 8)
    .map((option) => {
      const id = option.id.startsWith("outcome:")
        ? option.id
        : `outcome:${option.id}`;
      return {
        id,
        label: option.label,
        description: option.detail,
        patch: {
          ...parseClarificationOptionId(id, option.label),
          outcomeNote: [option.label, option.detail].filter(Boolean).join(" — "),
        },
      };
    });

  const clarificationPrompt =
    answer.length <= 2_000
      ? answer
      : `${answer.slice(0, 1_900)}\n…\nChoose a scope (and delivery) option to continue.`;

  const normalized = normalizeClarificationPayload({
    clarificationPrompt,
    clarificationContext: draft.findings.slice(0, 2),
    clarificationOptions: sessionOptions.map((option, index) => ({
      id: option.id,
      label: option.label,
      ...(option.description ? { description: option.description } : {}),
      ...(index === 0
        ? {
            recommended: true,
            reason:
              option.description ||
              "Narrowest grounded scope from discovery.",
          }
        : {}),
    })),
    clarificationSession: {
      question:
        "Choose plan scope (and optionally first delivery) before I lock Change steps.",
      slotKind: "intent",
      options: sessionOptions,
    },
  });

  return {
    answer,
    clarificationPrompt: normalized.clarificationPrompt,
    clarificationOptions: normalized.clarificationOptions,
    clarificationSession: normalized.clarificationSession!,
  };
}
