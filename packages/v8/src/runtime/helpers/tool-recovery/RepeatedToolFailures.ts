/**
 * Repeated-failure guards for one run.
 *
 * - Patch rejections: after two rejected mutations on the same file, the tool
 *   result tells the model to re-read the file and resend one full hunk.
 * - Identical failing commands: a command that fails again with the same argv,
 *   exit code and output, with nothing run or edited in between, is noted as
 *   identical to the earlier call; a third such call is refused before running.
 *   A timed-out run, a passing run, changed output, or any edit or other command
 *   in between resets it, so polling and retries after a change pass through.
 */

import { extractChangedPathsFromToolArgs } from "../task/ExtractChangedPathsFromToolArgs";

export const TOOL_REPEAT_IDENTICAL_FAILURE = "tool_repeat_identical_failure";

/** Rejections on one file before the re-read guidance is added. */
export const PATCH_REJECTIONS_BEFORE_REREAD = 2;

/** Identical failures in a row before the next identical call is refused. */
export const IDENTICAL_FAILURES_BEFORE_REFUSAL = 2;

export const REPEATED_TOOL_FAILURES_SLICE = "repeatedToolFailures";

type Store = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

type CommandStreak = {
  key: string;
  command: string;
  exitCode: number;
  outputHash: string;
  count: number;
  calls: number[];
};

type RepeatedToolFailuresState = {
  /** Tool calls observed this run; call numbers in notes are 1-based. */
  calls: number;
  patchRejections: Record<string, number>;
  streak?: CommandStreak;
};

function readState(store: Store): RepeatedToolFailuresState {
  const state = store.getSlice<RepeatedToolFailuresState>(
    REPEATED_TOOL_FAILURES_SLICE,
  );
  return {
    calls: state?.calls ?? 0,
    patchRejections: { ...(state?.patchRejections ?? {}) },
    ...(state?.streak ? { streak: state.streak } : {}),
  };
}

function commandOf(args: unknown): { key: string; command: string } | undefined {
  if (!args || typeof args !== "object") return undefined;
  const { argv, stdin } = args as { argv?: unknown; stdin?: unknown };
  if (!Array.isArray(argv) || argv.length === 0) return undefined;
  if (!argv.every((part) => typeof part === "string")) return undefined;
  return {
    key: JSON.stringify([argv, typeof stdin === "string" ? stdin : null]),
    command: (argv as string[]).join(" "),
  };
}

function outputHash(output: unknown): string {
  const record =
    output && typeof output === "object"
      ? (output as { stdout?: unknown; stderr?: unknown })
      : undefined;
  const text =
    record && (typeof record.stdout === "string" || typeof record.stderr === "string")
      ? `${String(record.stdout ?? "")}\u0000${String(record.stderr ?? "")}`
      : JSON.stringify(output ?? null);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}

function exitCodeOf(output: unknown): number | undefined {
  if (!output || typeof output !== "object") return undefined;
  const exitCode = (output as { exitCode?: unknown }).exitCode;
  return typeof exitCode === "number" ? exitCode : undefined;
}

function rejectedPatchPath(args: unknown, output: unknown): string | undefined {
  const record =
    output && typeof output === "object"
      ? (output as { rejectedPatch?: { path?: unknown }; path?: unknown })
      : undefined;
  if (typeof record?.rejectedPatch?.path === "string") return record.rejectedPatch.path;
  if (typeof record?.path === "string") return record.path;
  return extractChangedPathsFromToolArgs(args)[0];
}

/** Refuse a third identical failing command before it runs. */
export function refuseIdenticalFailedCommand(
  store: Store,
  args: unknown,
): { reasonCode: string; content: string; preview: string } | undefined {
  const command = commandOf(args);
  const streak = readState(store).streak;
  if (
    !command ||
    !streak ||
    streak.key !== command.key ||
    streak.count < IDENTICAL_FAILURES_BEFORE_REFUSAL
  ) {
    return undefined;
  }
  const calls = streak.calls.map((call) => `#${call}`).join(" and ");
  const detail = `\`${streak.command}\` already failed ${streak.count} times in a row with exit ${streak.exitCode} and identical output (calls ${calls}), and nothing was edited or run in between. Running it again gives the same result. Edit the cause, or run a different command.`;
  return {
    reasonCode: TOOL_REPEAT_IDENTICAL_FAILURE,
    content: JSON.stringify({
      ok: false,
      reason: TOOL_REPEAT_IDENTICAL_FAILURE,
      detail,
    }),
    preview: `${TOOL_REPEAT_IDENTICAL_FAILURE}: ${detail}`.slice(0, 1_000),
  };
}

/**
 * Record one settled tool call. Returns a note for the model when the call
 * repeats a failure (identical command, or another rejection on the same file).
 */
export function observeSettledToolCall(
  store: Store,
  call: {
    args: unknown;
    effect: string;
    ok: boolean;
    output: unknown;
  },
): string | undefined {
  const state = readState(store);
  state.calls += 1;
  const callNumber = state.calls;
  let note: string | undefined;

  const command = commandOf(call.args);
  if (command) {
    const exitCode = exitCodeOf(call.output);
    if (exitCode === undefined || exitCode === 0) {
      delete state.streak;
    } else {
      const hash = outputHash(call.output);
      const prior = state.streak;
      if (
        prior &&
        prior.key === command.key &&
        prior.exitCode === exitCode &&
        prior.outputHash === hash
      ) {
        state.streak = {
          ...prior,
          count: prior.count + 1,
          calls: [...prior.calls, callNumber].slice(-IDENTICAL_FAILURES_BEFORE_REFUSAL),
        };
        note = `identical to call #${prior.calls[0]}: same command, exit ${exitCode}, same output, and nothing edited or run in between; change approach. Sending it again unchanged will be refused.`;
      } else {
        state.streak = {
          key: command.key,
          command: command.command.slice(0, 200),
          exitCode,
          outputHash: hash,
          count: 1,
          calls: [callNumber],
        };
      }
    }
  } else if (call.effect === "mutate" || call.effect === "process") {
    if (call.ok) delete state.streak;
  }

  if (call.effect === "mutate") {
    if (call.ok) {
      for (const path of extractChangedPathsFromToolArgs(call.args)) {
        delete state.patchRejections[path];
      }
    } else {
      const path = rejectedPatchPath(call.args, call.output);
      if (path) {
        const count = (state.patchRejections[path] ?? 0) + 1;
        state.patchRejections[path] = count;
        if (count >= PATCH_REJECTIONS_BEFORE_REREAD) {
          note = `${count} rejected edits on ${path}. Re-read ${path} now (currentContent in this result, when present, is the file as it is), then resend one full hunk: oldText copied exactly from the file, and newText the complete replacement for that block with every bracket it opens closed.`;
        }
      }
    }
  }

  store.setSlice(REPEATED_TOOL_FAILURES_SLICE, state);
  return note;
}
