/**
 * Persist TaskList + handoffs after mutate settle (S11-TASK).
 */

import {
  commandLineSatisfies,
  mergeMutationEvidence,
  mutationEvidencePaths,
  taskNeedsVerifyEvidence,
  verifyRunMeetsExpectation,
  type TaskList,
} from "../../../modules/task-list";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";
import {
  mayChangeWorkspace,
  type ToolEffectClass,
} from "../../tools/ClassifyToolEffect";
import { innermostCommandArgv } from "../../../tool-runtime";
import { settleActiveTask } from "../campaign/SettleActiveTask";
import {
  MAX_RECORDED_COMMAND_RUNS,
  persistSettleResult,
  type ActiveTaskEvidence,
} from "./ActiveTaskEvidence";
import { detectEnvironmentDenial } from "./EnvironmentDenial";
import { extractChangedPathsFromToolArgs } from "./ExtractChangedPathsFromToolArgs";
import { extractMutationEvidenceFromToolArgs } from "./ExtractMutationEvidenceFromToolArgs";
import { commandVerifyExcerpt } from "./CommandVerifyExcerpt";

const COMMAND_TOOLS = new Set(["run_command", "run_readonly_command"]);

export function applyTaskSettleToStore(input: {
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
  args: unknown;
  effect: ToolEffectClass;
  status: "succeeded" | "failed";
  toolId?: string;
  output?: unknown;
}): string[] {
  if (
    input.status === "failed" &&
    input.effect === "read" &&
    missingPathInspection(input.output)
  ) {
    // Reading a path that no longer exists confirms its absence. That is the
    // inspection a later "unchanged" declaration needs for a removed file.
    recordInspectionPaths(
      input.store,
      extractChangedPathsFromToolArgs(input.args, input.toolId),
    );
  }

  if (input.status === "succeeded" && (input.effect === "read" || input.effect === "mutate")) {
    const paths = extractChangedPathsFromToolArgs(input.args, input.toolId);
    const mutations =
      input.effect === "mutate"
        ? extractMutationEvidenceFromToolArgs(input.args, input.toolId)
        : [];
    if (paths.length > 0 || mutations.length > 0) {
      const prior =
        input.store.getSlice<ActiveTaskEvidence>("activeTaskEvidence") ?? {
          read: [],
          written: [],
          mutations: [],
          commands: [],
        };
      input.store.setSlice("activeTaskEvidence", {
        ...prior,
        read:
          input.effect === "read"
            ? [...new Set([...(prior.read ?? []), ...paths])].slice(-32)
            : (prior.read ?? []),
        written:
          input.effect === "mutate"
            ? [...new Set([...(prior.written ?? []), ...paths])].slice(-64)
            : (prior.written ?? []),
        mutations:
          input.effect === "mutate"
            ? mergeMutationEvidence(prior.mutations, mutations).slice(-64)
            : (prior.mutations ?? []),
      });
    }
  }

  const run = recordCommandRun({
    ...input,
    mayChangeWorkspace: mayChangeWorkspace(input.effect),
  });
  const verifyCodes = settleActiveVerifyFromCommand(input, run);
  if (verifyCodes) return verifyCodes;

  if (input.effect !== "mutate" || input.status !== "succeeded") {
    return [];
  }
  const taskList = input.store.getSlice<TaskList>("taskList");
  if (!taskList) return [];

  const mutations = extractMutationEvidenceFromToolArgs(input.args, input.toolId);
  const changedPaths = mutationEvidencePaths(mutations);
  const evidence =
    input.store.getSlice<ActiveTaskEvidence>("activeTaskEvidence") ?? {};
  const writtenPaths = evidence.written ?? [];
  const priorMutations = evidence.mutations ?? [];
  const priorPaths = [
    ...(input.store.getSlice<string[]>("changedFiles") ?? []),
    ...(input.store.getSlice<string[]>("mutatedPaths") ?? []),
  ];
  const handoffs = input.store.getSlice<TaskHandoffNote[]>("taskHandoffs");
  const result = settleActiveTask({
    taskList,
    handoffs,
    mutations,
    changedPaths,
    writtenPaths,
    priorPaths,
    priorMutations,
    editsLanded: mutations.length > 0 || changedPaths.length > 0,
    store: input.store,
  });
  persistSettleResult(input.store, result);
  return result.reasonCodes;
}

function missingPathInspection(output: unknown): boolean {
  if (output === undefined || output === null) return false;
  const text = typeof output === "string" ? output : JSON.stringify(output);
  return /does not exist|ENOENT|no such file or directory/i.test(text);
}

function recordInspectionPaths(
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  },
  paths: string[],
): void {
  if (paths.length === 0) return;
  const prior =
    store.getSlice<ActiveTaskEvidence>("activeTaskEvidence") ?? {
      read: [],
      written: [],
      mutations: [],
      commands: [],
    };
  store.setSlice("activeTaskEvidence", {
    ...prior,
    read: [...new Set([...(prior.read ?? []), ...paths])].slice(-32),
  });
}

type CommandRun = {
  commandLine: string;
  programLine?: string;
  exitCode: number | null;
  outputExcerpt?: string;
  environmentDenied?: string;
};

/** Record every finished command so verification claims can be checked. */
function recordCommandRun(input: {
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
  args: unknown;
  toolId?: string;
  output?: unknown;
  /** The tool class can change workspace state (program execution). */
  mayChangeWorkspace: boolean;
}): CommandRun | undefined {
  if (!input.toolId || !COMMAND_TOOLS.has(input.toolId)) return undefined;
  const commandLine = commandLineFrom(input.args, input.output);
  const exitCode = commandExitCode(input.output);
  if (!commandLine || exitCode === undefined) return undefined;
  const programLine = programLineFrom(input.args, input.output, commandLine);
  const environmentDenied =
    exitCode !== 0 ? detectEnvironmentDenial(input.output) : undefined;
  const outputExcerpt = commandVerifyExcerpt(input.output);
  const prior =
    input.store.getSlice<ActiveTaskEvidence>("activeTaskEvidence") ?? {};
  input.store.setSlice("activeTaskEvidence", {
    ...prior,
    commands: [
      ...(prior.commands ?? []),
      {
        commandLine,
        ...(programLine ? { programLine } : {}),
        exitCode,
        ...(input.mayChangeWorkspace ? { mayChangeWorkspace: true } : {}),
        ...(environmentDenied ? { environmentDenied } : {}),
        ...(outputExcerpt ? { outputExcerpt } : {}),
      },
    ].slice(-MAX_RECORDED_COMMAND_RUNS),
  });
  return {
    commandLine,
    ...(programLine ? { programLine } : {}),
    exitCode,
    ...(outputExcerpt ? { outputExcerpt } : {}),
    ...(environmentDenied ? { environmentDenied } : {}),
  };
}

/** The program an interpreter wrapper runs, when it differs from the line. */
function programLineFrom(
  args: unknown,
  output: unknown,
  commandLine: string,
): string | undefined {
  for (const source of [args, output]) {
    const argv = (source as { argv?: unknown } | null | undefined)?.argv;
    if (!Array.isArray(argv)) continue;
    const parts = argv.filter((part): part is string => typeof part === "string");
    if (parts.length === 0) continue;
    const inner = innermostCommandArgv(parts).join(" ");
    return inner !== commandLine ? inner : undefined;
  }
  return undefined;
}

/**
 * Close the active verification row when the command it declares passes.
 * Rows that declare no runnable command settle through `record_phase_outcome`.
 */
function settleActiveVerifyFromCommand(
  input: {
    store: {
      getSlice: <T>(key: string) => T | undefined;
      setSlice: (key: string, value: unknown) => void;
    };
  },
  run: CommandRun | undefined,
): string[] | undefined {
  if (!run || run.environmentDenied) return undefined;
  const taskList = input.store.getSlice<TaskList>("taskList");
  const active = taskList?.items.find((item) => item.status === "active");
  if (!taskList || !active || !taskNeedsVerifyEvidence(active)) return undefined;
  const verify = active.verify;
  const lines = run.programLine ? [run.commandLine, run.programLine] : [run.commandLine];
  if (!verify || !lines.some((line) => commandLineSatisfies(line, verify))) {
    return undefined;
  }
  if (
    !verifyRunMeetsExpectation({
      exitCode: run.exitCode,
      outputExcerpt: run.outputExcerpt,
      expectedExit: active.expectedExit,
      expectOutput: active.expectOutput,
    })
  ) {
    return undefined;
  }

  const handoffs = input.store.getSlice<TaskHandoffNote[]>("taskHandoffs");
  const result = settleActiveTask({
    taskList,
    handoffs,
    verifyPassed: true,
    doneSummary: "Phase verification passed",
    store: input.store,
  });
  persistSettleResult(input.store, result);
  return result.reasonCodes;
}

function commandLineFrom(args: unknown, output: unknown): string | undefined {
  return (
    argvLine(output) ??
    argvLine(args) ??
    commandString(args) ??
    commandString(output)
  );
}

function argvLine(source: unknown): string | undefined {
  if (!source || typeof source !== "object") return undefined;
  const argv = (source as { argv?: unknown }).argv;
  if (!Array.isArray(argv)) return undefined;
  const parts = argv.filter((part): part is string => typeof part === "string");
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function commandString(source: unknown): string | undefined {
  if (!source || typeof source !== "object") return undefined;
  const command = (source as { command?: unknown }).command;
  return typeof command === "string" && command.trim()
    ? command.trim()
    : undefined;
}

/** `null` = the run produced no exit status (stopped at its time limit). */
function commandExitCode(output: unknown): number | null | undefined {
  if (!output || typeof output !== "object") return undefined;
  const record = output as { exitCode?: unknown; result?: unknown };
  if (typeof record.exitCode === "number") return record.exitCode;
  if (record.exitCode === null) return null;
  if (record.result && typeof record.result === "object") {
    const nested = (record.result as { exitCode?: unknown }).exitCode;
    if (typeof nested === "number") return nested;
  }
  return undefined;
}
