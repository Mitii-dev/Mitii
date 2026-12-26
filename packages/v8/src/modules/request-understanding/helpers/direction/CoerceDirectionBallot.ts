/**
 * Soft-coerce common Officer ballot aliases before Zod parse.
 * Invalid enums used to wipe the whole LLM ballot → brittle deterministic fallback.
 */

const DIFFICULTY_ALIASES: Record<string, string> = {
  easy: "simple",
  medium: "moderate",
  hard: "complex",
  tough: "complex",
  huge: "very_complex",
};

const TASK_BAND_ALIASES: Record<string, string> = {
  standard: "small",
  tiny: "small",
  normal: "small",
  huge: "large",
  xl: "large",
};

const SCOPE_ALIASES: Record<string, string> = {
  focus_only: "single_location",
  focused: "single_location",
  local: "single_location",
  file: "single_location",
  single_file: "single_location",
  multi: "multi_file",
  repo: "repository",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function coerceEnum(
  value: unknown,
  aliases: Record<string, string>,
): unknown {
  if (typeof value !== "string") return value;
  const key = value.trim().toLowerCase();
  return aliases[key] ?? value;
}

/**
 * Returns a shallow-cloned ballot with known alias fields normalized.
 * Does not invent missing fields — Zod defaults still apply.
 */
export function coerceDirectionBallot(raw: unknown): unknown {
  const obj = asRecord(raw);
  if (!obj) return raw;

  const next: Record<string, unknown> = { ...obj };
  if ("difficulty" in next) {
    next.difficulty = coerceEnum(next.difficulty, DIFFICULTY_ALIASES);
  }
  if ("taskBand" in next) {
    next.taskBand = coerceEnum(next.taskBand, TASK_BAND_ALIASES);
  }
  if ("scope" in next) {
    next.scope = coerceEnum(next.scope, SCOPE_ALIASES);
  }
  if ("clarificationQuestions" in next) {
    next.clarificationQuestions = coerceClarificationQuestions(
      next.clarificationQuestions,
    );
  }
  return next;
}

function coerceClarificationQuestions(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((item) => {
    if (typeof item === "string" && item.trim()) {
      return { question: item.trim(), blocking: true, options: [], context: [] };
    }
    const record = asRecord(item);
    if (!record) return item;
    const next = { ...record };
    if (typeof next.question !== "string" && typeof next.text === "string") {
      next.question = next.text;
    }
    return next;
  });
}
