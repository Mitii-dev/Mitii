import {
  retainDiscoveryExcerpt,
  type DiscoveryFileRef,
} from "../../../modules/planning";

export type CapturedDiscoveryRead = {
  path?: string;
  excerpt: string;
  truncated: boolean;
  eof: boolean;
  nextStartLine?: number;
};

/**
 * Pull file text and continuation cursors out of a discovery read result.
 */
export function captureDiscoveryExcerpt(
  outputText: string,
  fallbackPath?: string,
): CapturedDiscoveryRead {
  const parsed = parseOutput(outputText);
  if (!parsed) {
    return {
      path: fallbackPath,
      excerpt: retainDiscoveryExcerpt(undefined, outputText),
      truncated: false,
      eof: true,
    };
  }
  const content =
    typeof parsed.content === "string" ? parsed.content : outputText;
  const truncated = parsed.truncated === true || parsed.eof === false;
  return {
    path: typeof parsed.path === "string" ? parsed.path : fallbackPath,
    excerpt: retainDiscoveryExcerpt(undefined, content),
    truncated,
    eof: parsed.eof !== false && !truncated,
    ...(typeof parsed.nextStartLine === "number"
      ? { nextStartLine: parsed.nextStartLine }
      : {}),
  };
}

export function mergeDiscoveryFileRead(
  files: readonly DiscoveryFileRef[],
  captured: CapturedDiscoveryRead,
  reason: string,
): DiscoveryFileRef[] {
  const path = captured.path?.trim();
  if (!path) return [...files];
  const existing = files.find((file) => file.path === path);
  const excerpt = retainDiscoveryExcerpt(existing?.excerpt, captured.excerpt);
  const next: DiscoveryFileRef = {
    path,
    reason,
    ...(existing?.symbols ? { symbols: existing.symbols } : {}),
    ...(excerpt ? { excerpt } : {}),
    truncated: captured.truncated,
    eof: captured.eof,
    ...(captured.nextStartLine ? { nextStartLine: captured.nextStartLine } : {}),
  };
  return [...files.filter((file) => file.path !== path), next];
}

function parseOutput(outputText: string): Record<string, unknown> | undefined {
  const trimmed = outputText.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
