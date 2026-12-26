import type { TaskDirectionAssessment } from "../../../modules/request-understanding";
import { parseClarificationOptionId } from "../../../modules/request-understanding";
import type {
  ClarificationPayload,
  ClarificationSession,
  ClarificationSessionOption,
} from "./ClarificationTypes";
import { normalizeClarificationPayload } from "./NormalizeClarificationPayload";

const SLOT_KINDS = new Set<NonNullable<ClarificationSession["slotKind"]>>([
  "interaction",
  "target",
  "scope",
  "outcome",
  "intent",
]);

/**
 * Early-decide card from the officer ballot. Empty option lists still
 * normalize onto fallback chips so hosts never get a blank textarea only.
 */
export function buildClarificationPayloadFromAssessment(
  assessment: TaskDirectionAssessment,
  fallbackQuestion?: string,
): ClarificationPayload {
  const first = assessment.clarificationQuestions[0];
  const question =
    first?.question?.trim() ||
    assessment.userQuestions[0]?.trim() ||
    fallbackQuestion?.trim() ||
    "What should I focus on?";
  const rawSlot = first?.slotKind;
  const slotKind = rawSlot && SLOT_KINDS.has(rawSlot as NonNullable<ClarificationSession["slotKind"]>)
    ? (rawSlot as NonNullable<ClarificationSession["slotKind"]>)
    : "intent";

  const sessionOptions: ClarificationSessionOption[] = (first?.options ?? [])
    .filter((option) => option.id.trim() && option.label.trim())
    .slice(0, 4)
    .map((option) => ({
      id: option.id,
      label: option.label,
      ...(option.description?.trim()
        ? { description: option.description.trim() }
        : {}),
      ...(option.recommended ? { recommended: true } : {}),
      ...(option.reason?.trim() ? { reason: option.reason.trim() } : {}),
      patch: parseClarificationOptionId(option.id, option.label),
    }));

  return normalizeClarificationPayload({
    clarificationPrompt: question,
    ...(first?.context?.length ? { clarificationContext: first.context } : {}),
    clarificationOptions: sessionOptions.map((option) => ({
      id: option.id,
      label: option.label,
      ...(option.description ? { description: option.description } : {}),
      ...(option.recommended ? { recommended: true } : {}),
      ...(option.reason ? { reason: option.reason } : {}),
    })),
    clarificationSession: {
      question,
      slotKind,
      options: sessionOptions,
    },
  });
}
