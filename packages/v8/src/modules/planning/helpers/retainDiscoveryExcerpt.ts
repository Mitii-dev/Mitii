const EXCERPT_LIMIT = 4_000;

/**
 * Keep a bounded excerpt. Long files keep the head and the tail so later
 * declarations stay visible to the planner.
 */
export function retainDiscoveryExcerpt(
  previous: string | undefined,
  next: string,
): string {
  const incoming = next.replace(/\u0000/g, "").trimEnd();
  if (!incoming) return previous?.slice(0, EXCERPT_LIMIT) ?? "";
  const merged = previous && !previous.includes(incoming)
    ? `${previous}\n${incoming}`
    : previous && previous.includes(incoming)
      ? previous
      : incoming;
  if (merged.length <= EXCERPT_LIMIT) return merged;
  const head = Math.floor(EXCERPT_LIMIT * 0.62);
  const tail = EXCERPT_LIMIT - head - 16;
  return `${merged.slice(0, head)}\n…\n${merged.slice(-tail)}`;
}
