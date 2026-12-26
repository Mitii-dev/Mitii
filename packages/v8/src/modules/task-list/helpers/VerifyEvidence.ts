/**
 * Command-line matching for verification evidence.
 * A passing command settles a verify row only when it is the command the row
 * declares (or the agent names it and it was actually recorded) — the tool or
 * ecosystem is never guessed from argv shape.
 */

export function normalizeCommandLine(line: string): string {
  return line
    .trim()
    .replace(/^check:\s*/i, "")
    .replace(/\s+/g, " ");
}

export function expectedVerifyExit(expectedExit: number | undefined): number {
  return typeof expectedExit === "number" ? expectedExit : 0;
}

export function verifyRunMeetsExpectation(params: {
  exitCode: number | null;
  outputExcerpt?: string;
  expectedExit?: number;
  expectOutput?: string;
}): boolean {
  if (params.exitCode === null) return false;
  if (params.exitCode !== expectedVerifyExit(params.expectedExit)) return false;
  const needle = params.expectOutput?.trim();
  if (!needle) return true;
  return (params.outputExcerpt ?? "").includes(needle);
}

const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);

/**
 * Bare `npm`, `npm run`, `pnpm`, and similar listings name no script.
 * Extra tokens after that listing are a different command.
 */
export function isHollowPackageManagerCommand(command: string): boolean {
  const tokens = normalizeCommandLine(command).split(" ").filter(Boolean);
  if (tokens.length === 0) return false;
  const manager = tokens[0]!.toLowerCase();
  if (!PACKAGE_MANAGERS.has(manager)) return false;
  if (tokens.length === 1) return true;
  return tokens.length === 2 && tokens[1]!.toLowerCase() === "run";
}

/**
 * True when `run` is `declared` or extends it with extra arguments
 * (token prefix). Prose such as "Validation succeeds" never matches.
 * A listing such as `npm run` matches only that exact listing.
 */
export function commandLineSatisfies(run: string, declared: string): boolean {
  const runTokens = normalizeCommandLine(run).split(" ").filter(Boolean);
  const declaredTokens = normalizeCommandLine(declared)
    .split(" ")
    .filter(Boolean);
  if (declaredTokens.length === 0 || runTokens.length < declaredTokens.length) {
    return false;
  }
  if (!declaredTokens.every((token, index) => runTokens[index] === token)) {
    return false;
  }
  if (
    runTokens.length > declaredTokens.length &&
    isHollowPackageManagerCommand(declared)
  ) {
    return false;
  }
  return true;
}
