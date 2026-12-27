/**
 * Detect when a finished command was refused by its execution environment
 * (sandbox, OS permission, missing program, a runtime that would not start)
 * rather than failing on its own logic.
 *
 * Signatures live in the verification module's environment-failure registry;
 * the command, language and tool are irrelevant.
 */

import { matchEnvironmentFailure } from "../../../modules/verification";

const TEXT_FIELDS = ["stderr", "stdout", "error", "message", "hint"] as const;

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

/** First output line carrying an environment refusal, trimmed; undefined if none. */
export function detectEnvironmentDenial(output: unknown): string | undefined {
  for (const text of textOf(output)) {
    const hit = matchEnvironmentFailure(text);
    if (hit) return hit.line;
  }
  return undefined;
}
