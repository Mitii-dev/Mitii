import {
  classifyCommandRisk,
  type CommandRiskAssessment,
} from "../../modules/decision-policy";
import { commandExecutorFor } from "./CommandPolicyEscalation";
import { resolveHostProjectStoreRootSync } from "../../tool-runtime";

/** The argv of a program-run call, when the call carries a valid one. */
export function commandArgvOf(
  toolId: string,
  args: unknown,
): string[] | undefined {
  if (!commandExecutorFor(toolId)) return undefined;
  const argv = (args as { argv?: unknown } | null | undefined)?.argv;
  return Array.isArray(argv) &&
    argv.length > 0 &&
    argv.every((part) => typeof part === "string" && part.length > 0)
    ? (argv as string[])
    : undefined;
}

/** What a program-run call is about to do, or undefined for other tools. */
export function assessCommandCall(input: {
  toolId: string;
  args: unknown;
  workspaceRoot?: string;
}): (CommandRiskAssessment & { argv: string[] }) | undefined {
  const argv = commandArgvOf(input.toolId, input.args);
  if (!argv) return undefined;
  return {
    ...classifyCommandRisk({
      argv,
      workspaceRoot: input.workspaceRoot,
      hostProjectStoreRoot: resolveHostProjectStoreRootSync(input.workspaceRoot),
    }),
    argv,
  };
}
