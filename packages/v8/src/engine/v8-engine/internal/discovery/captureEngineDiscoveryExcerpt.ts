import { retainDiscoveryExcerpt } from "../../../../modules/planning";
import type { DiscoveryFileRef } from "../../../../modules/planning";

/**
 * Attach a bounded excerpt from an engine discovery read result.
 */
export function captureEngineDiscoveryExcerpt(
  output: unknown,
): Pick<DiscoveryFileRef, "excerpt" | "truncated" | "eof" | "nextStartLine"> {
  const record = asRecord(output);
  const content =
    typeof record?.content === "string"
      ? record.content
      : typeof output === "string"
        ? output
        : "";
  const excerpt = retainDiscoveryExcerpt(undefined, content);
  const truncated = record?.truncated === true || record?.eof === false;
  return {
    ...(excerpt ? { excerpt } : {}),
    truncated,
    eof: record?.eof !== false && !truncated,
    ...(typeof record?.nextStartLine === "number"
      ? { nextStartLine: record.nextStartLine }
      : {}),
  };
}

export function mergeEngineDiscoveryExcerpt(
  existing: DiscoveryFileRef | undefined,
  next: Pick<DiscoveryFileRef, "excerpt" | "truncated" | "eof" | "nextStartLine">,
): Pick<DiscoveryFileRef, "excerpt" | "truncated" | "eof" | "nextStartLine"> {
  const excerpt = next.excerpt
    ? retainDiscoveryExcerpt(existing?.excerpt, next.excerpt)
    : existing?.excerpt;
  return {
    ...(excerpt ? { excerpt } : {}),
    truncated: next.truncated,
    eof: next.eof,
    ...(next.nextStartLine ? { nextStartLine: next.nextStartLine } : {}),
  };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}
