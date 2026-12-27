import { parseClarificationOptionId } from "../../../modules/request-understanding";
import {
  CLARIFICATION_CONTEXT_LINE_MAX,
  CLARIFICATION_CONTEXT_LINES_MAX,
  CLARIFICATION_PROMPT_MAX,
} from "../../contracts/output/ClarificationLimits";
import type {
  ClarificationOptionPayload,
  ClarificationPayload,
  ClarificationSessionOption,
} from "./ClarificationTypes";

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;

export const FALLBACK_CLARIFICATION_OPTIONS: readonly ClarificationOptionPayload[] =
  [
    {
      id: "outcome:investigate",
      label: "Investigate first",
      description: "Look up the missing target, failure, or constraint before changing anything.",
      recommended: true,
      reason: "The ask is still underspecified for a safe next step.",
    },
    {
      id: "outcome:act",
      label: "Make a targeted change",
      description: "Apply a focused edit once the intended outcome is confirmed.",
    },
    {
      id: "outcome:explain",
      label: "Explain the options",
      description: "Describe possible next steps without changing the workspace.",
    },
  ];

/**
 * One card shape for every clarify origin: 2–4 options, exactly one
 * recommended choice sorted first. Custom input stays host-owned.
 */
export function normalizeClarificationPayload(
  payload: ClarificationPayload,
): ClarificationPayload {
  const prompt = clampText(
    payload.clarificationPrompt.replace(/\s+/g, " ").trim(),
    CLARIFICATION_PROMPT_MAX,
  );
  const context = (payload.clarificationContext ?? [])
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((line) => clampText(line, CLARIFICATION_CONTEXT_LINE_MAX))
    .slice(0, CLARIFICATION_CONTEXT_LINES_MAX);

  const seeded = dedupeOptions(payload.clarificationOptions);
  const options =
    seeded.length >= MIN_OPTIONS
      ? seeded.slice(0, MAX_OPTIONS)
      : mergeFallback(seeded);

  const recommendedIndex = pickRecommendedIndex(options);
  const normalizedOptions = options.map((option, index) => {
    const recommended = index === recommendedIndex;
    const reason = option.reason?.trim();
    return {
      id: option.id,
      label: option.label,
      ...(option.description?.trim()
        ? { description: option.description.trim() }
        : {}),
      ...(recommended ? { recommended: true as const } : {}),
      ...(recommended
        ? {
            reason:
              reason ||
              option.description?.trim() ||
              "Best default given the current ask and evidence.",
          }
        : reason
          ? { reason }
          : {}),
    };
  });

  const recommended = normalizedOptions[recommendedIndex]!;
  const ordered = [
    recommended,
    ...normalizedOptions.filter((_, index) => index !== recommendedIndex),
  ];

  const sessionOptions = ordered.map((option) => {
    const existing = payload.clarificationSession?.options.find(
      (item) => item.id === option.id,
    );
    const session: ClarificationSessionOption = {
      id: option.id,
      label: option.label,
      ...(option.description ? { description: option.description } : {}),
      ...(option.recommended ? { recommended: true } : {}),
      ...(option.reason ? { reason: option.reason } : {}),
      patch:
        existing?.patch ?? parseClarificationOptionId(option.id, option.label),
    };
    return session;
  });

  return {
    clarificationPrompt: prompt || "What should I focus on?",
    ...(context.length > 0 ? { clarificationContext: context } : {}),
    clarificationOptions: ordered,
    clarificationSession: {
      question: payload.clarificationSession?.question ?? prompt,
      slotKind: payload.clarificationSession?.slotKind ?? "intent",
      options: sessionOptions,
    },
  };
}

function dedupeOptions(
  options: readonly ClarificationOptionPayload[],
): ClarificationOptionPayload[] {
  const seen = new Set<string>();
  const next: ClarificationOptionPayload[] = [];
  for (const option of options) {
    const id = option.id.trim();
    const label = option.label.trim();
    if (!id || !label || seen.has(id) || isCustomChip(label)) continue;
    seen.add(id);
    next.push({
      id,
      label,
      ...(option.description?.trim()
        ? { description: option.description.trim() }
        : {}),
      ...(option.recommended ? { recommended: true } : {}),
      ...(option.reason?.trim() ? { reason: option.reason.trim() } : {}),
    });
  }
  return next;
}

function mergeFallback(
  seeded: readonly ClarificationOptionPayload[],
): ClarificationOptionPayload[] {
  const next = [...seeded];
  for (const option of FALLBACK_CLARIFICATION_OPTIONS) {
    if (next.length >= MIN_OPTIONS) break;
    if (next.some((item) => item.id === option.id)) continue;
    next.push({ ...option });
  }
  return next.slice(0, MAX_OPTIONS);
}

function pickRecommendedIndex(
  options: readonly ClarificationOptionPayload[],
): number {
  const marked = options.findIndex((option) => option.recommended === true);
  return marked >= 0 ? marked : 0;
}

function clampText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function isCustomChip(label: string): boolean {
  return /^(other|custom|something else)$/i.test(label.trim());
}
