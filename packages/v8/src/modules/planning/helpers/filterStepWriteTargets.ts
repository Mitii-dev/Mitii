const DATA_FILE = /\.(?:ya?ml|md|json)$/i;

/**
 * Keep write targets the step text actually names.
 */
export function filterStepWriteTargets(
  targetRefs: readonly string[],
  stepText: string,
): string[] {
  if (targetRefs.length <= 1) return [...targetRefs];
  const text = stepText.toLowerCase();
  const named = targetRefs.filter((target) => {
    const normalized = target.replace(/\\/g, "/");
    const base = normalized.split("/").pop() ?? normalized;
    return text.includes(normalized.toLowerCase()) || text.includes(base.toLowerCase());
  });
  if (named.length === 0) return [...targetRefs];
  return targetRefs.filter((target) => {
    if (named.includes(target)) return true;
    if (!DATA_FILE.test(target)) return true;
    return false;
  });
}
