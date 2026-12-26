/**
 * Score finish verification from declared plan commands and the recorded
 * command journal. Diagnostics/diff stay on the verification runner; this
 * helper never re-runs plan commands.
 */

import type { PlanArtifact } from "../../../modules/planning";
import {
  commandLineSatisfies,
  expectedVerifyExit,
  isHollowPackageManagerCommand,
  normalizeCommandLine,
  verifyRunMeetsExpectation,
} from "../../../modules/task-list";
import { agentTestChecksFailed } from "./SummarizeAgentVerifyEvidence";
import {
  COMMAND_VERIFY_EXCERPT_CHARS,
  commandVerifyExcerpt,
} from "./CommandVerifyExcerpt";

export type FinishVerifyJournalEntry = {
  toolName?: string;
  toolId?: string;
  status?: string;
  output?: unknown;
  outputPreview?: string;
  outputExcerpt?: string;
  summary?: string;
  exitCode?: number;
};

export type DeclaredVerifyCommand = {
  command: string;
  expectedExit?: number;
  expectOutput?: string;
};

export type FinishVerifyScore = {
  failed: boolean;
  unavailable: boolean;
  failedCommand?: string;
};

export function finishAgentVerifyFlags(score: FinishVerifyScore): {
  agentVerifyFailed?: true;
  agentVerifyUnavailable?: true;
} {
  return {
    ...(score.failed ? { agentVerifyFailed: true as const } : {}),
    ...(score.unavailable ? { agentVerifyUnavailable: true as const } : {}),
  };
}

type RecordedFinishRun = {
  commandLine: string;
  exitCode: number | null;
  outputExcerpt?: string;
};

/**
 * When a plan exists, score declared commands. With no plan, fall back to
 * recorded verify-shaped commands so a failed typecheck or test still blocks
 * a false pass.
 */
export function scoreFinishVerifyEvidence(input: {
  journal: readonly FinishVerifyJournalEntry[];
  plan?: PlanArtifact;
  changedFiles?: readonly string[];
}): FinishVerifyScore {
  const declared = input.plan ? collectDeclaredVerifyCommands(input.plan) : [];
  if (declared.length === 0) {
    return {
      failed: agentTestChecksFailed(input.journal),
      unavailable: false,
    };
  }

  const runs = collectRecordedFinishRuns(input.journal);
  let failed = false;
  let unavailable = false;
  let failedCommand: string | undefined;
  for (const item of declared) {
    const match = lastMatchingRun(runs, item.command);
    if (!match) {
      unavailable = true;
      continue;
    }
    if (
      !verifyRunMeetsExpectation({
        exitCode: match.exitCode,
        outputExcerpt: match.outputExcerpt,
        expectedExit: item.expectedExit,
        expectOutput: item.expectOutput,
      }) &&
      !isLeftoverDeclaredFailure({
        item,
        first: firstMatchingRun(runs, item.command),
        last: match,
        changedFiles: input.changedFiles,
      })
    ) {
      failed = true;
      failedCommand ??= item.command;
    }
  }
  return {
    failed,
    unavailable: failed ? false : unavailable,
    ...(failedCommand ? { failedCommand } : {}),
  };
}

export function collectDeclaredVerifyCommands(
  plan: PlanArtifact,
): DeclaredVerifyCommand[] {
  const declared: DeclaredVerifyCommand[] = [];
  const seen = new Set<string>();
  const push = (item: DeclaredVerifyCommand) => {
    const key = normalizeCommandLine(item.command);
    if (!key || seen.has(key)) return;
    seen.add(key);
    declared.push({ ...item, command: key });
  };

  for (const phase of plan.phases) {
    for (const step of phase.steps) {
      const command = step.verification?.trim();
      if (!command || !isDeclaredVerifyCommand(command)) continue;
      push({
        command,
        ...(typeof step.expectedExit === "number"
          ? { expectedExit: step.expectedExit }
          : {}),
        ...(step.expectOutput ? { expectOutput: step.expectOutput } : {}),
      });
    }
  }
  for (const command of plan.verification.commands) {
    if (!isDeclaredVerifyCommand(command)) continue;
    push({ command });
  }
  return declared;
}

function isDeclaredVerifyCommand(text: string): boolean {
  const value = normalizeCommandLine(text);
  const head = value.split(" ").filter(Boolean)[0];
  if (!head) return false;
  if (/^(?:the|a|an|run|check|verify|confirm|ensure)$/i.test(head)) {
    return false;
  }
  if (isHollowPackageManagerCommand(value)) return false;
  return /^[A-Za-z0-9_.:/@+-]+$/.test(head);
}

function lastMatchingRun(
  runs: readonly RecordedFinishRun[],
  declared: string,
): RecordedFinishRun | undefined {
  for (let index = runs.length - 1; index >= 0; index -= 1) {
    const run = runs[index]!;
    if (commandLineSatisfies(run.commandLine, declared)) return run;
  }
  return undefined;
}

function firstMatchingRun(
  runs: readonly RecordedFinishRun[],
  declared: string,
): RecordedFinishRun | undefined {
  return runs.find((run) => commandLineSatisfies(run.commandLine, declared));
}

/**
 * A declared command that already failed the same way before this change, or
 * whose remaining diagnostics sit entirely outside the files this run touched,
 * is leftover workspace noise — not a regression of the current work.
 */
function isLeftoverDeclaredFailure(input: {
  item: DeclaredVerifyCommand;
  first?: RecordedFinishRun;
  last: RecordedFinishRun;
  changedFiles?: readonly string[];
}): boolean {
  const lastMeets = verifyRunMeetsExpectation({
    exitCode: input.last.exitCode,
    outputExcerpt: input.last.outputExcerpt,
    expectedExit: input.item.expectedExit,
    expectOutput: input.item.expectOutput,
  });
  if (lastMeets) return false;
  // A matching exit with a missing expectOutput is a real miss, not leftover
  // workspace noise from a truncated journal hint.
  if (
    input.last.exitCode !== null &&
    input.last.exitCode === expectedVerifyExit(input.item.expectedExit)
  ) {
    return false;
  }
  if (input.first && input.first !== input.last) {
    const firstMeets = verifyRunMeetsExpectation({
      exitCode: input.first.exitCode,
      outputExcerpt: input.first.outputExcerpt,
      expectedExit: input.item.expectedExit,
      expectOutput: input.item.expectOutput,
    });
    if (!firstMeets && sameDeclaredFailure(input.first, input.last)) {
      const paths = diagnosticPaths(input.last.outputExcerpt);
      if (paths.length === 0) return true;
      return diagnosticsOutsideChangedFiles(
        input.last.outputExcerpt,
        input.changedFiles,
      );
    }
  }
  return diagnosticsOutsideChangedFiles(
    input.last.outputExcerpt,
    input.changedFiles,
  );
}

function sameDeclaredFailure(
  first: RecordedFinishRun,
  last: RecordedFinishRun,
): boolean {
  if (first.exitCode !== last.exitCode) return false;
  const left = normalizeHint(first.outputExcerpt);
  const right = normalizeHint(last.outputExcerpt);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

function diagnosticsOutsideChangedFiles(
  excerpt: string | undefined,
  changedFiles: readonly string[] | undefined,
): boolean {
  const paths = diagnosticPaths(excerpt);
  if (paths.length === 0) return false;
  const changed = new Set(
    (changedFiles ?? []).map((path) =>
      path.trim().replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase(),
    ),
  );
  return paths.every((path) => !changed.has(path));
}

function diagnosticPaths(excerpt: string | undefined): string[] {
  if (!excerpt) return [];
  const found = new Set<string>();
  const re =
    /(?:^|[\s"'`(])((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.[A-Za-z0-9]+)/g;
  let hit: RegExpExecArray | null;
  while ((hit = re.exec(excerpt)) !== null) {
    found.add(hit[1]!.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase());
  }
  return [...found];
}

function normalizeHint(excerpt: string | undefined): string {
  return (excerpt ?? "").trim().replace(/\s+/g, " ").slice(0, 160).toLowerCase();
}

function collectRecordedFinishRuns(
  journal: readonly FinishVerifyJournalEntry[],
): RecordedFinishRun[] {
  const runs: RecordedFinishRun[] = [];
  for (const entry of journal) {
    const toolName = entry.toolName ?? entry.toolId;
    if (toolName !== "run_readonly_command" && toolName !== "run_command") {
      continue;
    }
    const parsed = parseFinishCommand(entry);
    if (!parsed) continue;
    runs.push(parsed);
  }
  return runs;
}

function parseFinishCommand(
  entry: FinishVerifyJournalEntry,
): RecordedFinishRun | undefined {
  const payload = commandPayload(entry.output) ?? previewPayload(entry);
  const commandLine = payload?.commandLine;
  if (!commandLine) return undefined;
  const exitCode =
    typeof entry.exitCode === "number"
      ? entry.exitCode
      : (payload.exitCode ?? null);
  const outputExcerpt =
    clipExcerpt(entry.outputExcerpt) ??
    payload?.outputExcerpt ??
    commandVerifyExcerpt(entry.output);
  return {
    commandLine,
    exitCode,
    ...(outputExcerpt ? { outputExcerpt } : {}),
  };
}

function clipExcerpt(value: string | undefined): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  return text.slice(0, COMMAND_VERIFY_EXCERPT_CHARS);
}

function previewPayload(entry: FinishVerifyJournalEntry):
  | { commandLine: string; exitCode?: number | null; outputExcerpt?: string }
  | undefined {
  if (typeof entry.outputPreview === "string" && entry.outputPreview.trim()) {
    try {
      const parsed = commandPayload(JSON.parse(entry.outputPreview) as unknown);
      if (parsed) return parsed;
    } catch {
      // Truncated previews still carry argv/exit in compact JSON fragments.
    }
  }
  const summary = entry.summary?.trim() ?? "";
  const argvMatch = /argv="([^"]+)"/.exec(summary);
  if (!argvMatch?.[1]) return undefined;
  return { commandLine: argvMatch[1], exitCode: entry.exitCode };
}

function commandPayload(value: unknown):
  | { commandLine: string; exitCode?: number | null; outputExcerpt?: string }
  | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as {
    argv?: unknown;
    command?: unknown;
    exitCode?: unknown;
    stdout?: unknown;
    stderr?: unknown;
    hint?: unknown;
  };
  const argv = Array.isArray(record.argv)
    ? record.argv.filter((part): part is string => typeof part === "string")
    : [];
  const commandLine =
    argv.length > 0
      ? argv.join(" ")
      : typeof record.command === "string"
        ? record.command.trim()
        : "";
  if (!commandLine) return undefined;
  const excerpt = commandVerifyExcerpt(record) ??
    (typeof record.hint === "string" && record.hint.length > 0
      ? record.hint.slice(0, COMMAND_VERIFY_EXCERPT_CHARS)
      : undefined);
  return {
    commandLine,
    ...(typeof record.exitCode === "number"
      ? { exitCode: record.exitCode }
      : record.exitCode === null
        ? { exitCode: null }
        : {}),
    ...(excerpt ? { outputExcerpt: excerpt } : {}),
  };
}
