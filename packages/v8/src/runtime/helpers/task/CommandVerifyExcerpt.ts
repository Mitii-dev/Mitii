/** Shared stdout/stderr window for auto-settle and finish verification. */
export const COMMAND_VERIFY_EXCERPT_CHARS = 4_000;

/**
 * Join process stdout/stderr into the excerpt verify matching scores.
 * Compact journal hints are not a substitute: npm banners hide later output.
 */
export function commandVerifyExcerpt(output: unknown): string | undefined {
  if (!output || typeof output !== "object") return undefined;
  const record = output as Record<string, unknown>;
  const nested =
    record.result && typeof record.result === "object"
      ? (record.result as Record<string, unknown>)
      : undefined;
  const parts = [record, nested]
    .flatMap((source) =>
      source
        ? [source.stdout, source.stderr, source.output, source.text]
        : [],
    )
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  if (parts.length === 0) return undefined;
  return parts.join("\n").slice(0, COMMAND_VERIFY_EXCERPT_CHARS);
}
