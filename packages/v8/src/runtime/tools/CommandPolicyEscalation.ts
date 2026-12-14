/**
 * A command the policy refuses is not a dead end: the user can approve that
 * exact call. Refusals that mean "outside what was granted" escalate to an
 * approval; refusals that mean "malformed call" stay corrections for the model.
 */

/** Tool-runtime reason codes that mean the command is outside the grant. */
const POLICY_EXCEPTION_REASONS = new Set([
  "command_not_allowed",
  "command_injection",
]);

/**
 * Tools whose refusal can escalate, mapped to the tool that runs the approved
 * command. A read-only inspection tool never runs an unlisted program itself;
 * the approved call is made through the program-execution tool.
 */
const EXCEPTION_EXECUTORS: Readonly<Record<string, string>> = {
  run_command: "run_command",
  run_readonly_command: "run_command",
};

/** The tool that runs an approved command for `toolId`, if it runs programs. */
export function commandExecutorFor(toolId: string): string | undefined {
  return EXCEPTION_EXECUTORS[toolId];
}

export interface PolicyException {
  /** Tool that executes the command once the user approves it. */
  toolId: string;
  reason: string;
  argv: string[];
}

/** The refused call as a policy exception, or undefined when it is not one. */
export function policyExceptionFor(input: {
  toolId: string;
  args: unknown;
  reasonCode: string | undefined;
}): PolicyException | undefined {
  const executor = EXCEPTION_EXECUTORS[input.toolId];
  if (!executor) return undefined;
  if (!input.reasonCode || !POLICY_EXCEPTION_REASONS.has(input.reasonCode)) {
    return undefined;
  }
  const argv = (input.args as { argv?: unknown } | null | undefined)?.argv;
  if (
    !Array.isArray(argv) ||
    argv.length === 0 ||
    argv.some((part) => typeof part !== "string" || part.length === 0)
  ) {
    return undefined;
  }
  return {
    toolId: executor,
    reason: input.reasonCode,
    argv: [...(argv as string[])],
  };
}

/** Human line for the approval card. */
export function describePolicyException(
  exception: Pick<PolicyException, "reason" | "argv"> & { riskDetail?: string },
): string {
  const why =
    exception.reason === "command_injection"
      ? "uses shell syntax the command policy blocks"
      : "is outside the commands granted for this run";
  const risk = exception.riskDetail ? ` ${exception.riskDetail}` : "";
  return `This command ${why}.${risk} ${exception.argv.join(" ")}`;
}

/** Human line for an approval of a command judged risky by what it does. */
export function describeRiskyCommand(input: {
  detail: string;
  argv: readonly string[];
}): string {
  return `${input.detail} ${input.argv.join(" ")}`;
}
