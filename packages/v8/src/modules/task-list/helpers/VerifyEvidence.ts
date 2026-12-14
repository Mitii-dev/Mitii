/**
 * Command-line matching for verification evidence.
 * A passing command settles a verify row only when it is the command the row
 * declares (or the agent names it and it was actually recorded) — the tool or
 * ecosystem is never guessed from argv shape.
 */

export function normalizeCommandLine(line: string): string {
  return line.trim().replace(/\s+/g, " ");
}

/**
 * True when `run` is `declared` or extends it with extra arguments
 * (token prefix). Prose such as "Validation succeeds" never matches.
 */
export function commandLineSatisfies(run: string, declared: string): boolean {
  const runTokens = normalizeCommandLine(run).split(" ").filter(Boolean);
  const declaredTokens = normalizeCommandLine(declared)
    .split(" ")
    .filter(Boolean);
  if (declaredTokens.length === 0 || runTokens.length < declaredTokens.length) {
    return false;
  }
  return declaredTokens.every((token, index) => runTokens[index] === token);
}
