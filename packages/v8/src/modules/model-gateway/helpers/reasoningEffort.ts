/**
 * Provider-agnostic handling of the `reasoning_effort` request field.
 *
 * Endpoints accept different level sets (a template may allow only
 * `low | high | xhigh`). The adapter never hard-codes a vendor list: it sends
 * the requested level, and when a provider rejects it with its supported
 * levels, the request is mapped to the nearest supported level once and the
 * result is remembered for the lifetime of the port.
 */

/** Ordered weakest → strongest; unknown provider levels are ignored. */
export const REASONING_EFFORT_SCALE = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
] as const;

export type ReasoningEffortDecision =
  | { kind: "levels"; levels: string[] }
  | { kind: "omit" };

const EFFORT_FIELD = /reasoning[_ ]?effort/i;
const LEVEL_LIST = [
  /supported\s+(?:levels?|values?)\s*(?:are|is)?\s*[:=]?\s*\[?([^\]\n.}]+)/i,
  /(?:must\s+be\s+)?one\s+of\s*[:=]?\s*\[?([^\]\n.}]+)/i,
  /(?:expected|allowed)\s+(?:levels?|values?)\s*[:=]?\s*\[?([^\]\n.}]+)/i,
];

function normalizeLevel(raw: string): string {
  return raw.replace(/["'`\[\]\\]/g, "").trim().toLowerCase();
}

/**
 * Read a provider 400 that rejects `reasoning_effort`.
 * Returns the supported levels when the provider lists them, `omit` when it
 * rejects the field without listing levels, and `undefined` for any other
 * error (so unrelated failures are never retried).
 */
export function parseReasoningEffortRejection(
  message: string | undefined,
): ReasoningEffortDecision | undefined {
  if (!message || !EFFORT_FIELD.test(message)) return undefined;
  for (const pattern of LEVEL_LIST) {
    const match = pattern.exec(message);
    if (!match?.[1]) continue;
    const levels = match[1]
      .split(/[,|/]|\bor\b/i)
      .map(normalizeLevel)
      .filter((level) => level.length > 0 && /^[a-z_]+$/.test(level));
    if (levels.length > 0) return { kind: "levels", levels };
  }
  return /unsupported|not supported|invalid|unknown|unrecognized|unexpected/i.test(
    message,
  )
    ? { kind: "omit" }
    : undefined;
}

function rank(level: string): number {
  return (REASONING_EFFORT_SCALE as readonly string[]).indexOf(level);
}

/**
 * Nearest supported level to `requested`. Ties resolve to the weaker level
 * (thinking costs tokens). Levels outside the known scale are used verbatim
 * only when nothing on the scale is available.
 */
export function mapEffortToSupported(
  requested: string,
  supported: readonly string[],
): string | undefined {
  if (supported.includes(requested)) return requested;
  const want = rank(requested);
  const ranked = supported
    .map((level) => ({ level, at: rank(level) }))
    .filter((entry) => entry.at >= 0);
  if (want < 0 || ranked.length === 0) return supported[0];
  ranked.sort(
    (a, b) => Math.abs(a.at - want) - Math.abs(b.at - want) || a.at - b.at,
  );
  return ranked[0]?.level;
}
