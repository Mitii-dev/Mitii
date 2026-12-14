/**
 * Detect when a finished command was refused by its execution environment
 * (sandbox, OS permission) rather than failing on its own logic.
 *
 * The signal is the operating system's own refusal code, which the process
 * reports verbatim; the command, language and tool are irrelevant.
 */

const ENVIRONMENT_REFUSAL = /\b(?:EPERM|Operation not permitted)\b/;
const MAX_EVIDENCE_CHARS = 200;
const TEXT_FIELDS = ["stderr", "stdout", "error", "message"] as const;

function textOf(output: unknown): string[] {
  if (!output || typeof output !== "object") return [];
  const record = output as Record<string, unknown>;
  const nested =
    record.result && typeof record.result === "object"
      ? (record.result as Record<string, unknown>)
      : undefined;
  return [record, nested]
    .flatMap((source) => (source ? TEXT_FIELDS.map((key) => source[key]) : []))
    .filter((value): value is string => typeof value === "string");
}

/** First output line carrying an OS refusal code, trimmed; undefined if none. */
export function detectEnvironmentDenial(output: unknown): string | undefined {
  for (const text of textOf(output)) {
    const line = text.split(/\r?\n/).find((l) => ENVIRONMENT_REFUSAL.test(l));
    if (line) return line.trim().slice(0, MAX_EVIDENCE_CHARS);
  }
  return undefined;
}
