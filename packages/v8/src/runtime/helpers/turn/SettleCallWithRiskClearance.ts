import {
  COMMAND_RISK_REQUIRES_APPROVAL,
  type CommandRisk,
} from "../../../modules/decision-policy";
import type { ToolInvocationRecord } from "../tool-journal";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import { withApprovedCommand } from "../../tools/ApprovedCommandGrant";
import {
  classifyToolEffect,
  type ToolEffectClass,
} from "../../tools/ClassifyToolEffect";
import { policyExceptionFor } from "../../tools/CommandPolicyEscalation";
import type { ToolCallCache } from "../store/ToolCallCache";
import type { ToolOutputRelay } from "../events/ToolOutputRelay";
import { settleToolCallWithCache } from "./SettleToolCallWithCache";

/**
 * Run one tool call whose command (if any) the risk classifier has already
 * cleared for the current approval mode.
 *
 * - `run_command` carries the exact cleared argv as single-call authority, so
 *   the granted-prefix list is not asked a second time.
 * - A read-only command tool that refuses a cleared program is retried once
 *   through the program-execution tool with the same exact argv.
 */
export async function settleCallWithRiskClearance(input: {
  journal: ToolInvocationRecord[];
  toolCache: ToolCallCache;
  store: Parameters<typeof settleToolCallWithCache>[0]["store"];
  tools: RuntimeDependencies["tools"];
  toolId: string;
  args: unknown;
  effect: ToolEffectClass;
  invocationId: string;
  grant: GrantSurface;
  /** The classified command, when the call is a program run. */
  command: { argv: readonly string[]; risk: CommandRisk } | undefined;
  signal?: AbortSignal;
  outputRelay: ToolOutputRelay;
  /** Window-scaled content budget passed to the tool runtime. */
  maxContentChars?: number;
}): Promise<{
  settled: Awaited<ReturnType<typeof settleToolCallWithCache>>;
  journal: ToolInvocationRecord[];
  reasonCodes: string[];
  /** Tool and invocation that produced the result (differs after a retry). */
  execToolId: string;
  execId: string;
}> {
  const run = (toolId: string, grant: GrantSurface, callId: string) =>
    input.tools
      ? () =>
          input.tools!.execute({
            toolId,
            args: input.args,
            grant,
            invocationId: callId,
            signal: input.signal,
            onOutput: input.outputRelay.onOutput,
            ...(input.maxContentChars !== undefined
              ? { maxContentChars: input.maxContentChars }
              : {}),
          })
      : undefined;

  // Cleared = the approval mode lets this class of command run unasked.
  const cleared =
    input.command !== undefined &&
    !COMMAND_RISK_REQUIRES_APPROVAL[input.grant.approvalMode ?? "never"][
      input.command.risk
    ];
  const firstGrant =
    cleared && input.command && input.toolId === "run_command"
      ? withApprovedCommand(input.grant, input.toolId, input.command.argv)
      : input.grant;
  let settled = await settleToolCallWithCache({
    journal: input.journal,
    toolCache: input.toolCache,
    store: input.store,
    toolId: input.toolId,
    args: input.args,
    effect: input.effect,
    invocationId: input.invocationId,
    execute: run(input.toolId, firstGrant, input.invocationId),
  });
  input.outputRelay.flush();
  let journal = settled.journal;
  const reasonCodes = [...settled.reasonCodes];
  let execToolId = input.toolId;
  let execId = input.invocationId;

  const refusal =
    cleared && settled.status === "failed"
      ? policyExceptionFor({
          toolId: input.toolId,
          args: input.args,
          reasonCode: settled.denial,
        })
      : undefined;
  if (refusal && refusal.toolId !== input.toolId) {
    execToolId = refusal.toolId;
    execId = `${input.invocationId}:run`;
    settled = await settleToolCallWithCache({
      journal,
      toolCache: input.toolCache,
      store: input.store,
      toolId: execToolId,
      args: input.args,
      effect: classifyToolEffect(execToolId),
      invocationId: execId,
      execute: run(
        execToolId,
        withApprovedCommand(input.grant, execToolId, refusal.argv),
        execId,
      ),
    });
    input.outputRelay.flush();
    journal = settled.journal;
    reasonCodes.push(...settled.reasonCodes, "command_risk_cleared_run");
  }
  return { settled, journal, reasonCodes, execToolId, execId };
}
