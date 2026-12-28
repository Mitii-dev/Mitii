/**
 * On mutation-approve resume: execute the pending tool and stamp the hydrate
 * snapshot so the turn loop continues from saved messages (no rediscovery).
 */

import type { StoreSnapshot } from "../store/StoreSnapshot";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import { withApprovedCommand } from "../../tools/ApprovedCommandGrant";
import type { RuntimeModelMessage } from "../../ports/RuntimeModelPort";
import {
  classifyToolEffect,
  mayChangeWorkspace,
} from "../../tools/ClassifyToolEffect";
import { createToolOutputRelay } from "../events/ToolOutputRelay";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import { applyTaskSettleToStore } from "../task/ApplyTaskSettleToStore";
import {
  formatToolMessageContent,
  previewToolOutput,
} from "./TurnLoopToolEventHelpers";
import { WORKSPACE_EPOCH_SLICE } from "./SettleToolCallWithCache";
import { toolResultContentChars } from "../tool-serialize";
import { settleApprovedToolSummary } from "./ToolSummariesStore";
import {
  pushRuntimeToolCompletedEvent,
  pushRuntimeToolStartedEvent,
} from "../events/PushRuntimeModelEvents";
import {
  summarizeExecutedCommand,
  summarizeToolCall,
} from "../tool-recovery";
import {
  APPROVED_COMMANDS_SLICE,
  rememberApprovedArgv,
} from "../../tools/RememberApprovedCommands";

export type PendingMutation = {
  toolId?: string;
  invocationId?: string;
  args?: unknown;
  /** Present when the user is approving a command the policy refused. */
  policyException?: { toolId?: string; reason?: string; argv?: string[] };
};

export async function settleApprovedMutationOnResume(input: {
  snapshot: StoreSnapshot | undefined;
  checkpointPayload?: Record<string, unknown>;
  tools?: RuntimeToolExecutorPort;
  /** Live command output goes here while the approved call runs. */
  eventSink?: RuntimeEventSink;
  runId?: string;
  abortSignal?: AbortSignal;
}): Promise<{
  snapshot: StoreSnapshot | undefined;
  reasonCodes: string[];
  settled: boolean;
  /** True when the tool result was restored into the turn loop (any outcome). */
  canContinueLoop: boolean;
  toolId?: string;
  summary?: string;
  /** Why the approved call did not succeed; the host shows it when the run cannot continue. */
  failure?: { code: string; message: string };
}> {
  const reasonCodes: string[] = [];
  const pending = resolvePending(input.snapshot, input.checkpointPayload);
  if (!pending?.toolId || !pending.invocationId) {
    return {
      snapshot: input.snapshot,
      reasonCodes: ["resume_mutation_missing_pending"],
      settled: false,
      canContinueLoop: false,
    };
  }
  if (!input.tools) {
    return {
      snapshot: input.snapshot,
      reasonCodes: ["resume_mutation_missing_tools"],
      settled: false,
      canContinueLoop: false,
    };
  }

  // Approving a program run approves that exact argv, whether the pause was a
  // command-policy exception or an every-mutation approval of a process call.
  const approvedArgv =
    pending.policyException?.argv ?? approvedProcessArgv(pending);
  const baseGrant = grantForApprovedSettle(input.snapshot?.slices.decision);
  // Single-call authority for exactly the command the user approved, even
  // when the run's own grant (a read-only route) never listed the tool.
  const grant: GrantSurface = approvedArgv?.length
    ? withApprovedCommand(baseGrant, pending.toolId, approvedArgv)
    : baseGrant;

  const outputRelay = createToolOutputRelay({
    sink: input.eventSink,
    runId: input.runId ?? "",
    callId: pending.invocationId,
  });
  const summary =
    summarizeToolCall(pending.toolId, pending.args) ?? summarizePending(pending);
  if (input.eventSink && input.runId) {
    pushRuntimeToolStartedEvent(input.eventSink, {
      runId: input.runId,
      callId: pending.invocationId,
      toolName: pending.toolId,
      ...(summary ? { summary } : {}),
    });
  }
  const contentChars = toolResultContentChars({
    getSlice: <T,>(key: string) => input.snapshot?.slices[key] as T | undefined,
  });
  const executed = await input.tools.execute({
    toolId: pending.toolId,
    args: pending.args ?? {},
    grant,
    invocationId: pending.invocationId,
    signal: input.abortSignal,
    onOutput: input.runId ? outputRelay.onOutput : undefined,
    maxContentChars: contentChars,
  });
  outputRelay.flush();
  const loggedSummary =
    summarizeExecutedCommand(pending.toolId, executed.output) ?? summary;
  const outputPreview = previewToolOutput(
    executed.output,
    executed.reasonCode,
    executed.ok,
  );
  if (input.eventSink && input.runId) {
    pushRuntimeToolCompletedEvent(input.eventSink, {
      runId: input.runId,
      callId: pending.invocationId,
      toolName: pending.toolId,
      status: executed.ok ? "succeeded" : "failed",
      ...(loggedSummary ? { summary: loggedSummary } : {}),
      ...(executed.reasonCode
        ? { reasonCode: executed.reasonCode.slice(0, 80) }
        : {}),
      ...(outputPreview ? { outputPreview } : {}),
    });
  }

  reasonCodes.push(
    executed.ok
      ? "resume_mutation_tool_settled"
      : "resume_mutation_tool_failed",
  );

  const toolContent = formatToolMessageContent(executed.output, {
    ok: executed.ok,
    reason: executed.reasonCode,
    status: executed.ok ? "succeeded" : "failed",
    ...(!executed.ok && executed.warnings?.length
      ? { note: executed.warnings.join("; ").slice(0, 500) }
      : {}),
  }, contentChars);

  const priorMessages = Array.isArray(input.snapshot?.slices.turnLoopMessages)
    ? (input.snapshot!.slices.turnLoopMessages as RuntimeModelMessage[])
    : [];
  const messages = patchPendingToolMessage(
    priorMessages,
    pending.invocationId,
    toolContent,
  );

  const nextSlices: Record<string, unknown> = {
    ...(input.snapshot?.slices ?? {}),
    pendingMutationApproval: undefined,
    mutationSettledOnResume: true,
    turnLoopMessages: messages,
    [APPROVED_COMMANDS_SLICE]: rememberApprovedArgv(
      input.snapshot?.slices[APPROVED_COMMANDS_SLICE] as
        | ReadonlyArray<readonly string[]>
        | undefined,
      approvedArgv,
    ),
  };

  settleApprovedToolSummary(nextSlices, {
    invocationId: pending.invocationId,
    toolId: pending.toolId,
    ok: executed.ok,
    ...(loggedSummary ? { summary: loggedSummary } : {}),
    output: executed.output,
    ...(outputPreview ? { outputPreview } : {}),
    ...(executed.reasonCode ? { reasonCode: executed.reasonCode } : {}),
  });

  // The approved write ran outside the turn loop — record it as evidence so the
  // active task row settles like any other landed mutation.
  if (executed.ok) {
    // Only mutate/process calls ever wait for approval, so anything the
    // classifier does not recognise is a mutation of unknown shape.
    const classified = classifyToolEffect(pending.toolId);
    const effect = mayChangeWorkspace(classified) ? classified : "mutate";
    const epoch = nextSlices[WORKSPACE_EPOCH_SLICE];
    nextSlices[WORKSPACE_EPOCH_SLICE] =
      (typeof epoch === "number" ? epoch : 0) + 1;
    const sliceStore = {
      getSlice: <T>(key: string) => nextSlices[key] as T | undefined,
      setSlice: (key: string, value: unknown) => {
        nextSlices[key] = value;
      },
    };
    reasonCodes.push(
      ...applyTaskSettleToStore({
        store: sliceStore,
        args: pending.args ?? {},
        effect,
        status: "succeeded",
        toolId: pending.toolId,
        output: executed.output,
      }),
    );
  }

  const snapshot: StoreSnapshot | undefined = input.snapshot
    ? {
        ...input.snapshot,
        slices: nextSlices,
        capturedAt: new Date().toISOString(),
      }
    : undefined;

  return {
    snapshot,
    reasonCodes,
    settled: executed.ok,
    // A call that ran badly (timeout, non-zero exit) or was refused is still a
    // result: the model sees it as the tool message and reports it, exactly
    // as it would mid-run. Only a run with nothing to continue ends here.
    canContinueLoop: Boolean(snapshot) && messages.length > 0,
    toolId: pending.toolId,
    summary: summarizePending(pending),
    ...(executed.ok
      ? {}
      : {
          failure: describeApprovedCallFailure(pending, executed, approvedArgv),
        }),
  };
}

export function resolvePending(
  snapshot: StoreSnapshot | undefined,
  payload?: Record<string, unknown>,
): PendingMutation | undefined {
  const fromSlice = snapshot?.slices.pendingMutationApproval as
    | PendingMutation
    | undefined;
  if (fromSlice?.toolId && fromSlice.invocationId) return fromSlice;
  if (!payload) return undefined;
  const toolId =
    typeof payload.toolId === "string"
      ? payload.toolId
      : typeof payload.toolName === "string"
        ? payload.toolName
        : undefined;
  const invocationId =
    typeof payload.invocationId === "string"
      ? payload.invocationId
      : typeof payload.callId === "string"
        ? payload.callId
        : typeof payload.approvalId === "string"
          ? payload.approvalId.replace(/^appr_/, "")
          : undefined;
  if (!toolId || !invocationId) return undefined;
  return {
    toolId,
    invocationId,
    args: payload.args,
  };
}

export function patchPendingToolMessage(
  messages: RuntimeModelMessage[],
  invocationId: string,
  content: string,
): RuntimeModelMessage[] {
  let patched = false;
  const next = messages.map((m) => {
    if (m.role === "tool" && m.toolCallId === invocationId) {
      patched = true;
      return { ...m, content };
    }
    return m;
  });
  if (!patched) {
    next.push({
      role: "tool",
      toolCallId: invocationId,
      content,
    });
  }
  return next;
}

function summarizePending(pending: PendingMutation): string {
  return `${pending.toolId ?? "tool"} (${pending.invocationId ?? "?"})`;
}

/** Host already approved — write grant with approvalMode never for this settle. */
function grantForApprovedSettle(decision: unknown): GrantSurface {
  const compiled =
    decision &&
    typeof decision === "object" &&
    "toolGrant" in decision &&
    decision.toolGrant &&
    typeof decision.toolGrant === "object"
      ? (decision.toolGrant as {
          allowedTools?: string[];
          maximumWorkspaceEffect?: GrantSurface["maximumWorkspaceEffect"];
          allowedEffects?: string[];
          pathScopes?: string[];
          commandRules?: GrantSurface["commandRules"];
        })
      : undefined;
  if (compiled?.allowedTools && compiled.allowedTools.length > 0) {
    return {
      allowedTools: [...compiled.allowedTools],
      maximumWorkspaceEffect: compiled.maximumWorkspaceEffect ?? "write",
      allowedEffects: [
        ...(compiled.allowedEffects ?? ["workspace_write"]),
      ],
      approvalMode: "never",
      pathScopes: [...(compiled.pathScopes ?? [])],
      ...(compiled.commandRules?.length
        ? { commandRules: compiled.commandRules }
        : {}),
    };
  }
  return {
    allowedTools: [
      "apply_patch",
      "delete_file",
      "move_file",
      "run_command",
      "run_readonly_command",
    ],
    maximumWorkspaceEffect: "write",
    allowedEffects: ["workspace_write", "process_execute"],
    approvalMode: "never",
    pathScopes: [],
  };
}

function approvedProcessArgv(pending: PendingMutation): string[] | undefined {
  if (pending.toolId !== "run_command") return undefined;
  const argv = (pending.args as { argv?: unknown } | undefined)?.argv;
  return Array.isArray(argv) &&
    argv.length > 0 &&
    argv.every((part) => typeof part === "string" && part.length > 0)
    ? (argv as string[])
    : undefined;
}

/** Human-readable reason an approved call still did not run. */
function describeApprovedCallFailure(
  pending: PendingMutation,
  executed: { reasonCode?: string; warnings?: string[] },
  argv?: readonly string[],
): { code: string; message: string } {
  const code = executed.reasonCode?.trim() || "approved_call_failed";
  const detail = executed.warnings?.find((w) => w.trim().length > 0);
  const subject = argv?.length
    ? `\`${argv.join(" ").slice(0, 200)}\``
    : summarizePending(pending);
  return {
    code,
    message: `The approved call did not run (${code}): ${subject}${
      detail ? ` — ${detail}` : ""
    }`,
  };
}
