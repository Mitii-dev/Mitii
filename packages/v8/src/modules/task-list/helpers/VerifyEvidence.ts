/**
 * Command-line matching for verification evidence.
 * A passing command settles a verify row only when it is the command the row
 * declares (or, for a row that declares none, the agent names it and it was
 * actually recorded) — the tool or ecosystem is never guessed from argv shape.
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
 * Shell words of a command line: single quotes are literal, double quotes
 * honour `\"`, `\\`, `\$` and `` \` ``, a bare backslash escapes the next
 * character. Undefined when a quote is left open.
 */
export function shellWords(line: string): string[] | undefined {
  const words: string[] = [];
  let word = "";
  let inWord = false;
  let quote: "'" | '"' | undefined;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]!;
    if (quote === "'") {
      if (char === "'") quote = undefined;
      else word += char;
      continue;
    }
    if (quote === '"') {
      if (char === '"') {
        quote = undefined;
      } else if (char === "\\" && /["\\$`]/.test(line[index + 1] ?? "")) {
        word += line[index + 1];
        index += 1;
      } else {
        word += char;
      }
      continue;
    }
    if (/\s/.test(char)) {
      if (inWord) words.push(word);
      word = "";
      inWord = false;
      continue;
    }
    inWord = true;
    if (char === "'" || char === '"') {
      quote = char;
    } else if (char === "\\" && index + 1 < line.length) {
      word += line[index + 1];
      index += 1;
    } else {
      word += char;
    }
  }
  if (quote) return undefined;
  if (inWord) words.push(word);
  return words;
}

/**
 * Ways to read a line as tokens: as written, and with shell quoting removed
 * (a declared `node -e "a b"` and a run recorded as `argv.join(" ")` then
 * share the unquoted form).
 */
function tokenReadings(line: string): string[][] {
  const normalized = normalizeCommandLine(line);
  const raw = normalized.split(" ").filter(Boolean);
  const words = shellWords(normalized);
  if (!words) return [raw];
  const unquoted = words.join(" ").split(/\s+/).filter(Boolean);
  return unquoted.join(" ") === raw.join(" ") ? [raw] : [raw, unquoted];
}

function tokensExtend(runTokens: string[], declaredTokens: string[]): boolean {
  return (
    declaredTokens.length > 0 &&
    runTokens.length >= declaredTokens.length &&
    declaredTokens.every((token, index) => runTokens[index] === token)
  );
}

/**
 * True when `run` is `declared` or extends it with extra arguments
 * (token prefix), reading either side with or without shell quoting.
 * Prose such as "Validation succeeds" never matches.
 * A listing such as `npm run` matches only that exact listing.
 */
export function commandLineSatisfies(run: string, declared: string): boolean {
  const exactOnly = isHollowPackageManagerCommand(declared);
  const runReadings = tokenReadings(run);
  return tokenReadings(declared).some((declaredTokens) =>
    runReadings.some(
      (runTokens) =>
        tokensExtend(runTokens, declaredTokens) &&
        (!exactOnly || runTokens.length === declaredTokens.length),
    ),
  );
}

/**
 * The run that judges a declared verify command: the latest recorded run any
 * of whose lines satisfies it. Settle and finish both judge by this run, so a
 * different command (even one the agent names as its proof) never decides it.
 */
export function latestDeclaredRun<Run>(
  runs: readonly Run[],
  declared: string,
  lines: (run: Run) => readonly string[],
): Run | undefined {
  for (let index = runs.length - 1; index >= 0; index -= 1) {
    const run = runs[index]!;
    if (lines(run).some((line) => commandLineSatisfies(line, declared))) return run;
  }
  return undefined;
}

/** Same command either way round: neither line adds arguments to the other. */
export function commandLinesEquivalent(a: string, b: string): boolean {
  return commandLineSatisfies(a, b) && commandLineSatisfies(b, a);
}
