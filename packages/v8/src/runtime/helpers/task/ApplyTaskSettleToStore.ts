/**
 * Persist TaskList + handoffs after mutate settle (S11-TASK).
 */

import {
  commandLineSatisfies,
  mergeMutationEvidence,
  mutationEvidencePaths,
  taskNeedsVerifyEvidence,
  type TaskList,
} from "../../../modules/task-list";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";
import { settleActiveTask } from "../campaign/SettleActiveTask";
import {
  MAX_RECORDED_COMMAND_RUNS,
  persistSettleResult,
  type ActiveTaskEvidence,
} from "./ActiveTaskEvidence";
import { extractChangedPathsFromToolArgs } from "./ExtractChangedPathsFromToolArgs";
import { extractMutationEvidenceFromToolArgs } from "./ExtractMutationEvidenceFromToolArgs";

const COMMAND_TOOLS = new Set(["run_command", "run_readonly_command"]);

export function applyTaskSettleToStore(input: {
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
  args: unknown;
  effect: "none" | "read" | "mutate" | "external";
  status: "succeeded" | "failed";
  toolId?: string;
  output?: unknown;
}): string[] {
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

  const run = recordCommandRun(input);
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

type CommandRun = { commandLine: string; exitCode: number };

/** Record every finished command so verification claims can be checked. */
function recordCommandRun(input: {
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
  args: unknown;
  toolId?: string;
  output?: unknown;
}): CommandRun | undefined {
  if (!input.toolId || !COMMAND_TOOLS.has(input.toolId)) return undefined;
  const commandLine = commandLineFrom(input.args, input.output);
  const exitCode = commandExitCode(input.output);
  if (!commandLine || exitCode === undefined) return undefined;
  const prior =
    input.store.getSlice<ActiveTaskEvidence>("activeTaskEvidence") ?? {};
  input.store.setSlice("activeTaskEvidence", {
    ...prior,
    commands: [...(prior.commands ?? []), { commandLine, exitCode }].slice(
      -MAX_RECORDED_COMMAND_RUNS,
    ),
  });
  return { commandLine, exitCode };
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
  if (!run || run.exitCode !== 0) return undefined;
  const taskList = input.store.getSlice<TaskList>("taskList");
  const active = taskList?.items.find((item) => item.status === "active");
  if (!taskList || !active || !taskNeedsVerifyEvidence(active)) return undefined;
  if (!active.verify || !commandLineSatisfies(run.commandLine, active.verify)) {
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
  for (const source of [args, output]) {
    if (!source || typeof source !== "object") continue;
    const record = source as { argv?: unknown; command?: unknown };
    if (Array.isArray(record.argv)) {
      const parts = record.argv.filter(
        (part): part is string => typeof part === "string",
      );
      if (parts.length > 0) return parts.join(" ");
    }
    if (typeof record.command === "string" && record.command.trim()) {
      return record.command.trim();
    }
  }
  return undefined;
}

function commandExitCode(output: unknown): number | undefined {
  if (!output || typeof output !== "object") return undefined;
  const record = output as { exitCode?: unknown; result?: unknown };
  if (typeof record.exitCode === "number") return record.exitCode;
  if (record.result && typeof record.result === "object") {
    const nested = (record.result as { exitCode?: unknown }).exitCode;
    if (typeof nested === "number") return nested;
  }
  return undefined;
}
